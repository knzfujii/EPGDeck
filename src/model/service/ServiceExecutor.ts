import container from '../ModelContainer.js';
import * as containerSetter from '../ModelContainerSetter.js';

containerSetter.set(container);

const loggerModel = container.loggerModel;
// Service プロセスは直接ファイル出力せず、親プロセス（Operator）へ IPC 転送して単一ライターで書き込む
loggerModel.initialize('Service', { file: { enabled: false } });

let pendingLogSends = 0;
const flushWaiters: Array<() => void> = [];
const notifyIfFlushed = () => {
    if (pendingLogSends === 0 && flushWaiters.length > 0) {
        const waiters = flushWaiters.splice(0, flushWaiters.length);
        for (const resolve of waiters) {
            resolve();
        }
    }
};

loggerModel.onLog(entry => {
    if (typeof process.send !== 'undefined' && process.connected) {
        pendingLogSends++;
        try {
            process.send({ type: 'pushLog', entry }, undefined, undefined, () => {
                pendingLogSends = Math.max(0, pendingLogSends - 1);
                notifyIfFlushed();
            });
        } catch {
            pendingLogSends = Math.max(0, pendingLogSends - 1);
            notifyIfFlushed();
        }
    }
});

const flushPendingLogs = (timeoutMs: number = 500): Promise<void> => {
    if (pendingLogSends === 0) {
        return Promise.resolve();
    }

    return new Promise<void>(resolve => {
        let done = false;
        const finish = () => {
            if (!done) {
                done = true;
                clearTimeout(timer);
                resolve();
            }
        };
        const timer = setTimeout(finish, timeoutMs);
        flushWaiters.push(finish);
    });
};

const config = container.configuration.getConfig();
loggerModel.initialize('Service', {
    ...config.log,
    file: {
        ...config.log?.file,
        enabled: false,
    },
});

// IPCClient を取得してメッセージ受信開始
void container.ipcClient;

const log = loggerModel.getLogger();
process.on('uncaughtException', err => {
    log.system.fatal(`uncaughtException: ${err}`);
});

process.on('unhandledRejection', err => {
    log.system.fatal(`unhandledRejection: ${err}`);
});

let isExiting = false;
const cleanExit = async (reason: string) => {
    if (isExiting) {
        return;
    }
    isExiting = true;
    log.system.info(`ServiceExecutor is exiting (${reason}). cleaning up child processes...`);

    try {
        if (container.isBound('IStreamManageModel')) {
            const streamManage = container.streamManageModel;
            await streamManage.stopAll();
        }
    } catch (err: any) {
        log.system.error(`failed to stop all streams: ${err?.message || err}`);
    }

    try {
        if (container.isBound('IEncodeProcessManageModel')) {
            const encodeProcessManage = container.encodeProcessManageModel;
            await encodeProcessManage.killAll();
        }
    } catch (err: any) {
        log.system.error(`failed to kill all encode processes: ${err?.message || err}`);
    }

    try {
        await flushPendingLogs();
        await loggerModel.close();
    } catch {
        // ignore
    }

    process.exit(0);
};

// 親プロセス（Operator）が終了・切断されたら自プロセスも即座にクリーン終了する（バックグラウンド残存防止）
process.on('disconnect', () => {
    void cleanExit('disconnect');
});

process.on('SIGTERM', () => {
    void cleanExit('SIGTERM');
});

process.on('SIGINT', () => {
    void cleanExit('SIGINT');
});

const encodeFinishModel = container.encodeFinishModel;
encodeFinishModel.set();

const serviceServer = container.serviceServer;
try {
    serviceServer.start();
} catch (err: any) {
    log.system.fatal(err);
    process.exit(1);
}
