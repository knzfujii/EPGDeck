import container from '../ModelContainer.js';
import * as containerSetter from '../ModelContainerSetter.js';

containerSetter.set(container);

const loggerModel = container.loggerModel;
// EPGUpdater プロセスは直接ファイル出力せず、親プロセス（Operator）へ IPC 転送して単一ライターで書き込む
loggerModel.initialize('EPGUpdater', { file: { enabled: false } });

loggerModel.onLog(entry => {
    if (typeof process.send !== 'undefined' && process.connected) {
        try {
            process.send({ msg: 'log', entry });
        } catch {
            // ignore
        }
    }
});

const config = container.configuration.getConfig();
loggerModel.initialize('EPGUpdater', {
    ...config.log,
    file: {
        ...config.log?.file,
        enabled: false,
    },
});

const log = loggerModel.getLogger();
process.on('uncaughtException', err => {
    log.system.fatal(`uncaughtException: ${err}`);
});

process.on('unhandledRejection', err => {
    log.system.fatal(`unhandledRejection: ${err}`);
});

// 親プロセス（Operator）が終了・切断されたら自プロセスも即座にクリーン終了する（バックグラウンド残存防止）
process.on('disconnect', () => {
    log.system.info('parent process disconnected, exiting EPGUpdateExecutor');
    process.exit(0);
});

process.on('SIGTERM', () => {
    process.exit(0);
});

process.on('SIGINT', () => {
    process.exit(0);
});

const updater = container.epgUpdater;

void (async () => {
    // 初回更新 or event stream 更新時にエラーが発生する
    await updater.start().catch(() => {
        process.exit(1);
    });
})();
