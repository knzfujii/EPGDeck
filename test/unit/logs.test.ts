import { describe, expect, it, vi } from 'vitest';
import LoggerModel from '../../src/model/LoggerModel.js';
import LogManageModel from '../../src/model/service/log/LogManageModel.js';
import { LogEntry } from '../../src/model/ILogger.js';

describe('Logger & LogManageModel Tests', () => {
    it('LoggerModel should output logs and notify listeners', () => {
        const loggerModel = new LoggerModel();
        loggerModel.initialize('Operator', {
            level: 'debug',
            console: false,
            file: { enabled: false },
        });

        const receivedLogs: LogEntry[] = [];
        const unsubscribe = loggerModel.onLog(entry => {
            receivedLogs.push(entry);
        });

        const log = loggerModel.getLogger();
        log.system.info('Test system info');
        log.system.warn('Test system warn');
        log.stream.error('Test stream error');

        expect(receivedLogs.length).toBe(3);
        expect(receivedLogs[0].process).toBe('Operator');
        expect(receivedLogs[0].category).toBe('system');
        expect(receivedLogs[0].level).toBe('info');
        expect(receivedLogs[0].message).toBe('Test system info');

        expect(receivedLogs[2].category).toBe('stream');
        expect(receivedLogs[2].level).toBe('error');

        unsubscribe();
        log.system.info('After unsubscribe');
        expect(receivedLogs.length).toBe(3);
    });

    it('LogManageModel should buffer and filter logs properly', () => {
        const mockLoggerModel: any = {
            onLog: () => () => {},
        };
        const mockConfiguration: any = {
            getConfig: () => ({
                log: {
                    bufferSize: 5,
                },
            }),
        };
        const mockSocketIO: any = {
            emitLogs: () => {},
        };

        const logManage = new LogManageModel(mockLoggerModel, mockConfiguration, mockSocketIO);

        // Push 6 logs (buffer limit is 5)
        for (let i = 1; i <= 6; i++) {
            logManage.push({
                id: i,
                timestamp: Date.now() + i,
                process: i % 2 === 0 ? 'Service' : 'Operator',
                category: i === 1 ? 'stream' : 'system',
                level: i === 6 ? 'error' : 'info',
                message: `Log message number ${i}`,
            });
        }

        // Buffer size should be capped at 5
        expect(logManage.getBufferSize()).toBe(5);

        // Should contain id 2 to 6
        const allLogs = logManage.getLogs();
        expect(allLogs.length).toBe(5);
        expect(allLogs[0].id).toBe(2);
        expect(allLogs[4].id).toBe(6);

        // Filter by process
        const serviceLogs = logManage.getLogs({ process: 'Service' });
        expect(serviceLogs.every(l => l.process === 'Service')).toBe(true);

        // Filter by level
        const errorLogs = logManage.getLogs({ level: 'error' });
        expect(errorLogs.length).toBe(1);
        expect(errorLogs[0].level).toBe('error');

        // Search query
        const searched = logManage.getLogs({ search: 'number 4' });
        expect(searched.length).toBe(1);
        expect(searched[0].id).toBe(4);

        // Clear
        logManage.clear();
        expect(logManage.getBufferSize()).toBe(0);
    });

    it('LoggerModel should write formatted logs to file and close safely', async () => {
        const fs = await import('fs');
        const path = await import('path');
        const testDir = `/tmp/epgdeck_test_log_${Date.now()}`;
        const logFilePath = path.join(testDir, 'test.log');

        const loggerModel = new LoggerModel();
        loggerModel.initialize('Operator', {
            level: 'debug',
            console: false,
            file: {
                enabled: true,
                path: logFilePath,
                maxSize: 1024 * 1024,
                backups: 3,
            },
        });

        const log = loggerModel.getLogger();
        log.system.info('File log test message');
        log.stream.warn('Stream warning message');

        // close でストリームを確実にフラッシュ
        await loggerModel.close();

        expect(fs.existsSync(logFilePath)).toBe(true);
        const content = fs.readFileSync(logFilePath, 'utf-8');
        const lines = content.trim().split('\n');
        expect(lines.length).toBe(2);

        // フォーマット検証: YYYY-MM-DD HH:mm:ss.SSS [LEVEL] [Process][category] message
        const logRegex =
            /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\.\d{3}\s+\[(INFO|WARN)\]\s+\[Operator\]\[(system|stream)\]\s+(.*)$/;
        expect(logRegex.test(lines[0])).toBe(true);
        expect(lines[0]).toContain('[INFO] [Operator][system] File log test message');
        expect(logRegex.test(lines[1])).toBe(true);
        expect(lines[1]).toContain('[WARN] [Operator][stream] Stream warning message');

        // LogManageModel での読み込み互換性テスト
        const mockLoggerModel: any = { onLog: () => () => {} };
        const mockConfig: any = {
            getConfig: () => ({
                log: {
                    bufferSize: 10,
                    file: { enabled: true, path: logFilePath },
                },
            }),
        };
        const mockSocketIO: any = { emitLogs: () => {} };
        const logManage = new LogManageModel(mockLoggerModel, mockConfig, mockSocketIO);

        const loadedLogs = logManage.getLogs();
        expect(loadedLogs.length).toBe(2);
        expect(loadedLogs[0].process).toBe('Operator');
        expect(loadedLogs[0].category).toBe('system');
        expect(loadedLogs[0].level).toBe('info');
        expect(loadedLogs[0].message).toBe('File log test message');
        expect(loadedLogs[1].category).toBe('stream');
        expect(loadedLogs[1].level).toBe('warn');
        expect(loadedLogs[1].message).toBe('Stream warning message');

        // cleanup
        fs.unlinkSync(logFilePath);
        fs.rmdirSync(testDir);
    });

    it('LoggerModel circuit breaker should trip on consecutive file errors and recover after timeout', async () => {
        const fs = await import('fs');
        const path = await import('path');
        const testDir = `/tmp/epgdeck_test_cb_${Date.now()}`;
        const logFilePath = path.join(testDir, 'cb_test.log');

        const loggerModel = new LoggerModel();
        loggerModel.maxConsecutiveErrors = 2;
        loggerModel.circuitBreakerTimeoutMs = 100; // 100ms で復帰

        loggerModel.initialize('Operator', {
            level: 'debug',
            console: false,
            file: {
                enabled: true,
                path: logFilePath,
                maxSize: 1024 * 1024,
                backups: 2,
            },
        });

        expect(loggerModel.isCircuitBreakerOpen()).toBe(false);

        // 1回目のエラーをシミュレート
        const fileStream = (loggerModel as any).fileStream;
        expect(fileStream).toBeDefined();

        fileStream.emit('error', new Error('Simulated write error 1'));
        expect(loggerModel.isCircuitBreakerOpen()).toBe(false);

        // 2回目のエラー（maxConsecutiveErrors 到達）
        fileStream.emit('error', new Error('Simulated write error 2'));
        expect(loggerModel.isCircuitBreakerOpen()).toBe(true);

        // サーキットブレーカー開放中もログ出力でクラッシュしない
        const receivedLogs: LogEntry[] = [];
        loggerModel.onLog(entry => receivedLogs.push(entry));

        const log = loggerModel.getLogger();
        log.system.info('Message during circuit breaker open');
        expect(receivedLogs.length).toBe(1);

        // クールダウン（100ms）待機
        await new Promise(resolve => setTimeout(resolve, 150));
        expect(loggerModel.isCircuitBreakerOpen()).toBe(false);

        // クールダウン明けにログを出力すると自動回復（ストリーム再生成）
        log.system.info('Message after circuit breaker cooldown');
        expect(receivedLogs.length).toBe(2);

        await loggerModel.close();

        // cleanup
        if (fs.existsSync(logFilePath)) {
            fs.unlinkSync(logFilePath);
        }
        if (fs.existsSync(testDir)) {
            fs.rmdirSync(testDir);
        }
    });

    it('LoggerModel should not emit write-after-destroy errors when re-initialized after immediate write', async () => {
        const fs = await import('fs');
        const path = await import('path');
        const testDir = `/tmp/epgdeck_test_reinit_${Date.now()}`;
        const logPathA = path.join(testDir, 'a.log');
        const logPathB = path.join(testDir, 'b.log');

        const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const loggerModel = new LoggerModel();

        try {
            // 1. 同一ファイル設定での再初期化時はストリームを再利用しエラーを出さない
            loggerModel.initialize('Operator', {
                level: 'info',
                console: false,
                file: { enabled: true, path: logPathA, maxSize: 1024 * 1024, backups: 3 },
            });
            const initialStream = (loggerModel as any).fileStream;
            loggerModel.getLogger().system.info('config.yml read success');

            loggerModel.initialize('Operator', {
                level: 'info',
                console: false,
                file: { enabled: true, path: logPathA, maxSize: 1024 * 1024, backups: 3 },
            });
            expect((loggerModel as any).fileStream).toBe(initialStream);
            loggerModel.getLogger().system.info('check mirakurun');

            // 2. 別パスへの切り替え時も書き込み中の旧ストリームを安全に終了しエラーを出さない
            loggerModel.initialize('Operator', {
                level: 'info',
                console: false,
                file: { enabled: true, path: logPathB, maxSize: 1024 * 1024, backups: 3 },
            });
            expect((loggerModel as any).fileStream).not.toBe(initialStream);
            loggerModel.getLogger().system.info('switched path message');

            await loggerModel.close();
            // 旧ストリームの end() 完了を待機
            await new Promise(resolve => setTimeout(resolve, 50));

            expect(consoleErrorSpy).not.toHaveBeenCalled();
            expect(fs.readFileSync(logPathA, 'utf-8')).toContain('config.yml read success');
            expect(fs.readFileSync(logPathA, 'utf-8')).toContain('check mirakurun');
            expect(fs.readFileSync(logPathB, 'utf-8')).toContain('switched path message');
        } finally {
            consoleErrorSpy.mockRestore();
            fs.rmSync(testDir, { recursive: true, force: true });
        }
    });

    it('LoggerModel should not open a file stream before explicit initialize() is called', () => {
        const loggerModel = new LoggerModel();
        const log = loggerModel.getLogger();
        expect(log).toBeDefined();
        expect((loggerModel as any).fileStream).toBeNull();
    });

    it('LoggerModel.writeExternalEntry should unify multi-process logs into a single file across rotations without re-emitting listeners', async () => {
        const fs = await import('fs');
        const path = await import('path');
        const testDir = `/tmp/epgdeck_test_single_writer_${Date.now()}`;
        const logFilePath = path.join(testDir, 'epgdeck.log');
        const loggerModel = new LoggerModel();

        try {
            loggerModel.initialize('Operator', {
                level: 'info',
                console: false,
                file: {
                    enabled: true,
                    path: logFilePath,
                    maxSize: 1024,
                    backups: 3,
                },
            });

            const fileStream = (loggerModel as any).fileStream;
            const rotatedPromise = new Promise<void>((resolve, reject) => {
                const timer = setTimeout(() => reject(new Error('Rotation timeout')), 3000);
                fileStream.once('rotated', () => {
                    clearTimeout(timer);
                    resolve();
                });
            });

            const emitted: LogEntry[] = [];
            loggerModel.onLog(entry => emitted.push(entry));

            const log = loggerModel.getLogger();
            const baseTs = Date.UTC(2026, 0, 1, 0, 0, 0);

            // 3 プロセス混在で 1024B を確実に超えさせ、1 回目のローテーションを発生させる
            log.system.info(`operator-pre ${'x'.repeat(400)}`);
            loggerModel.writeExternalEntry({
                id: 1,
                timestamp: baseTs,
                process: 'Service',
                category: 'encode',
                level: 'info',
                message: `service-pre ${'y'.repeat(400)}`,
            });
            loggerModel.writeExternalEntry({
                id: 2,
                timestamp: baseTs + 500,
                process: 'EPGUpdater',
                category: 'system',
                level: 'info',
                message: `epg-pre ${'z'.repeat(400)}`,
            });

            // ローテーション完了イベントを待機
            await rotatedPromise;

            // writeExternalEntry はリスナーを再発火しない（IPC 無限ループ防止）
            expect(emitted.length).toBe(1);
            expect(emitted.every(e => e.process === 'Operator')).toBe(true);

            // ローテーション完了後に全3プロセスからの最終ログを出力
            log.system.info('final-operator-marker');
            loggerModel.writeExternalEntry({
                id: 9001,
                timestamp: baseTs + 60000,
                process: 'Service',
                category: 'system',
                level: 'info',
                message: 'final-service-marker',
            });
            loggerModel.writeExternalEntry({
                id: 9002,
                timestamp: baseTs + 61000,
                process: 'EPGUpdater',
                category: 'system',
                level: 'info',
                message: 'final-epg-marker',
            });

            await loggerModel.close();

            // ローテーションが発生してバックアップファイルが作られていること
            const files = fs.readdirSync(testDir);
            expect(files.length).toBeGreaterThan(1);

            // ローテーション後の最新アクティブファイル（epgdeck.log）に3プロセスすべての最終ログが集約されていること
            const activeContent = fs.readFileSync(logFilePath, 'utf-8');
            expect(activeContent).toContain('[INFO] [Operator][system] final-operator-marker');
            expect(activeContent).toContain('[INFO] [Service][system] final-service-marker');
            expect(activeContent).toContain('[INFO] [EPGUpdater][system] final-epg-marker');
        } finally {
            await loggerModel.close();
            fs.rmSync(testDir, { recursive: true, force: true });
        }
    });
});
