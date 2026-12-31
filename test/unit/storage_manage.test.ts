import * as fs from 'fs';
import { EventEmitter } from 'node:events';
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import ProcessUtil from '../../src/util/ProcessUtil.js';
import StorageManageModel from '../../src/model/operator/storage/StorageManageModel.js';

const mockSpawn = vi.hoisted(() => vi.fn());
vi.mock('node:child_process', async importOriginal => {
    const actual = await importOriginal<typeof import('node:child_process')>();
    return {
        ...actual,
        spawn: mockSpawn,
    };
});

describe('StorageManageModel Tests', () => {
    let dummyLogger: any;
    let mockSystemLog: any;
    let dummyConfig: any;
    let dummyRecordedManage: any;
    let dummyVideoFileDB: any;

    beforeEach(() => {
        mockSystemLog = { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() };
        dummyLogger = {
            getLogger: () => ({
                system: mockSystemLog,
            }),
        };
        dummyRecordedManage = {
            deleteVideoFile: vi.fn().mockResolvedValue(undefined),
        };
        dummyVideoFileDB = {
            findOldByParentDirectoryName: vi.fn(),
        };
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('should not delete recorded files when free storage is above limitThreshold (in MB)', async () => {
        // 100GB = 102400 MB threshold, available free = 150GB (153600 MB)
        dummyConfig = {
            getConfig: () => ({
                recording: {
                    storageCheckIntervalSeconds: 60,
                    directories: [
                        {
                            name: 'recorded',
                            path: '/dummy/recorded',
                            limitThreshold: 102400, // 100GB in MB
                            action: 'remove',
                        },
                    ],
                },
            }),
        };

        // 150 GB in bytes = 150 * 1024 * 1024 * 1024 bytes
        // 1 block = 4096 bytes
        const freeBytes = 150 * 1024 * 1024 * 1024;
        vi.spyOn(fs.promises, 'statfs').mockResolvedValue({
            bavail: freeBytes / 4096,
            bsize: 4096,
        } as any);

        const model = new StorageManageModel(dummyLogger, dummyConfig, dummyRecordedManage, dummyVideoFileDB);

        // private check 呼び出し
        await (model as any).check(dummyConfig.getConfig().recording.directories);

        expect(dummyVideoFileDB.findOldByParentDirectoryName).not.toHaveBeenCalled();
        expect(dummyRecordedManage.deleteVideoFile).not.toHaveBeenCalled();
    });

    it('should delete video files within target directory until free storage exceeds limitThreshold (in MB)', async () => {
        // 100GB = 102400 MB threshold
        dummyConfig = {
            getConfig: () => ({
                recording: {
                    storageCheckIntervalSeconds: 60,
                    directories: [
                        {
                            name: 'recorded',
                            path: '/dummy/recorded',
                            limitThreshold: 102400, // 100GB in MB
                            action: 'remove',
                        },
                    ],
                },
            }),
        };

        // 3段階で空き容量が変化:
        // 1回目: 80GB (81920 MB) -> 閾値(102400)以下なので削除対象
        // 2回目(1件削除後): 95GB (97280 MB) -> まだ閾値以下なので2件目削除
        // 3回目(2件削除後): 110GB (112640 MB) -> 閾値を超えたのでループ終了
        const statfsSpy = vi.spyOn(fs.promises, 'statfs');
        statfsSpy
            .mockResolvedValueOnce({
                bavail: (80 * 1024 * 1024 * 1024) / 4096,
                bsize: 4096,
            } as any)
            .mockResolvedValueOnce({
                bavail: (95 * 1024 * 1024 * 1024) / 4096,
                bsize: 4096,
            } as any)
            .mockResolvedValueOnce({
                bavail: (110 * 1024 * 1024 * 1024) / 4096,
                bsize: 4096,
            } as any);

        dummyVideoFileDB.findOldByParentDirectoryName
            .mockResolvedValueOnce({ id: 201, recordedId: 101, parentDirectoryName: 'recorded' })
            .mockResolvedValueOnce({ id: 202, recordedId: 102, parentDirectoryName: 'recorded' });

        const model = new StorageManageModel(dummyLogger, dummyConfig, dummyRecordedManage, dummyVideoFileDB);

        await (model as any).check(dummyConfig.getConfig().recording.directories);

        expect(dummyVideoFileDB.findOldByParentDirectoryName).toHaveBeenCalledTimes(2);
        expect(dummyVideoFileDB.findOldByParentDirectoryName).toHaveBeenNthCalledWith(1, 'recorded');
        expect(dummyVideoFileDB.findOldByParentDirectoryName).toHaveBeenNthCalledWith(2, 'recorded');
        expect(dummyRecordedManage.deleteVideoFile).toHaveBeenCalledTimes(2);
        expect(dummyRecordedManage.deleteVideoFile).toHaveBeenNthCalledWith(1, 201);
        expect(dummyRecordedManage.deleteVideoFile).toHaveBeenNthCalledWith(2, 202);
    });

    it('should scope deletions independently per directory when multiple directories are configured', async () => {
        dummyConfig = {
            getConfig: () => ({
                recording: {
                    storageCheckIntervalSeconds: 60,
                    directories: [
                        {
                            name: 'recorded',
                            path: '/dummy/recorded',
                            limitThreshold: 102400,
                            action: 'remove',
                        },
                        {
                            name: 'encoded',
                            path: '/dummy/encoded',
                            limitThreshold: 51200,
                            action: 'remove',
                        },
                    ],
                },
            }),
        };

        // 1) recorded のみ閾値以下、encoded は閾値超え
        const statfsSpy = vi.spyOn(fs.promises, 'statfs').mockImplementation(async (dirPath: any) => {
            if (dirPath === '/dummy/recorded') {
                const calls = statfsSpy.mock.calls.filter(c => c[0] === '/dummy/recorded').length;
                const gb = calls === 1 ? 80 : 120;
                return { bavail: (gb * 1024 * 1024 * 1024) / 4096, bsize: 4096 } as any;
            }
            return { bavail: (100 * 1024 * 1024 * 1024) / 4096, bsize: 4096 } as any;
        });

        dummyVideoFileDB.findOldByParentDirectoryName.mockResolvedValueOnce({
            id: 301,
            recordedId: 11,
            parentDirectoryName: 'recorded',
        });

        const model = new StorageManageModel(dummyLogger, dummyConfig, dummyRecordedManage, dummyVideoFileDB);
        await (model as any).check(dummyConfig.getConfig().recording.directories);

        expect(dummyVideoFileDB.findOldByParentDirectoryName).toHaveBeenCalledTimes(1);
        expect(dummyVideoFileDB.findOldByParentDirectoryName).toHaveBeenCalledWith('recorded');
        expect(dummyRecordedManage.deleteVideoFile).toHaveBeenCalledTimes(1);
        expect(dummyRecordedManage.deleteVideoFile).toHaveBeenCalledWith(301);

        // 2) 両方のディレクトリが閾値以下の場合、それぞれの保存先内で個別削除
        statfsSpy.mockClear();
        dummyVideoFileDB.findOldByParentDirectoryName.mockClear();
        dummyRecordedManage.deleteVideoFile.mockClear();

        statfsSpy.mockImplementation(async (dirPath: any) => {
            if (dirPath === '/dummy/recorded') {
                const calls = statfsSpy.mock.calls.filter(c => c[0] === '/dummy/recorded').length;
                const gb = calls === 1 ? 80 : 120;
                return { bavail: (gb * 1024 * 1024 * 1024) / 4096, bsize: 4096 } as any;
            }
            const calls = statfsSpy.mock.calls.filter(c => c[0] === '/dummy/encoded').length;
            const gb = calls === 1 ? 30 : 80;
            return { bavail: (gb * 1024 * 1024 * 1024) / 4096, bsize: 4096 } as any;
        });

        dummyVideoFileDB.findOldByParentDirectoryName
            .mockResolvedValueOnce({ id: 401, recordedId: 21, parentDirectoryName: 'recorded' })
            .mockResolvedValueOnce({ id: 501, recordedId: 22, parentDirectoryName: 'encoded' });

        await (model as any).check(dummyConfig.getConfig().recording.directories);

        expect(dummyVideoFileDB.findOldByParentDirectoryName).toHaveBeenNthCalledWith(1, 'recorded');
        expect(dummyVideoFileDB.findOldByParentDirectoryName).toHaveBeenNthCalledWith(2, 'encoded');
        expect(dummyRecordedManage.deleteVideoFile).toHaveBeenNthCalledWith(1, 401);
        expect(dummyRecordedManage.deleteVideoFile).toHaveBeenNthCalledWith(2, 501);
    });

    it('should warn and stop loop when no removable video file is found in directory', async () => {
        dummyConfig = {
            getConfig: () => ({
                recording: {
                    storageCheckIntervalSeconds: 60,
                    directories: [
                        {
                            name: 'recorded',
                            path: '/dummy/recorded',
                            limitThreshold: 102400,
                            action: 'remove',
                        },
                    ],
                },
            }),
        };

        vi.spyOn(fs.promises, 'statfs').mockResolvedValue({
            bavail: (50 * 1024 * 1024 * 1024) / 4096,
            bsize: 4096,
        } as any);
        dummyVideoFileDB.findOldByParentDirectoryName.mockResolvedValueOnce(null);

        const model = new StorageManageModel(dummyLogger, dummyConfig, dummyRecordedManage, dummyVideoFileDB);
        await (model as any).check(dummyConfig.getConfig().recording.directories);

        expect(dummyVideoFileDB.findOldByParentDirectoryName).toHaveBeenCalledTimes(1);
        expect(dummyRecordedManage.deleteVideoFile).not.toHaveBeenCalled();
        expect(mockSystemLog.warn).toHaveBeenCalledWith('no removable video file found in storage: recorded');
    });

    it('should not delete files if action is not remove even when free storage is below limitThreshold', async () => {
        dummyConfig = {
            getConfig: () => ({
                recording: {
                    storageCheckIntervalSeconds: 60,
                    directories: [
                        {
                            name: 'recorded',
                            path: '/dummy/recorded',
                            limitThreshold: 102400,
                            action: 'none',
                        },
                    ],
                },
            }),
        };

        // 50GB (51200 MB)
        vi.spyOn(fs.promises, 'statfs').mockResolvedValue({
            bavail: (50 * 1024 * 1024 * 1024) / 4096,
            bsize: 4096,
        } as any);

        const model = new StorageManageModel(dummyLogger, dummyConfig, dummyRecordedManage, dummyVideoFileDB);

        await (model as any).check(dummyConfig.getConfig().recording.directories);

        expect(dummyVideoFileDB.findOldByParentDirectoryName).not.toHaveBeenCalled();
        expect(dummyRecordedManage.deleteVideoFile).not.toHaveBeenCalled();
    });

    it('should correctly calculate free size in MB via getFreeSizeMB', async () => {
        dummyConfig = {
            getConfig: () => ({
                recording: {
                    storageCheckIntervalSeconds: 60,
                    directories: [],
                },
            }),
        };

        // 100GB = 100 * 1024 * 1024 * 1024 bytes = 107,374,182,400 bytes
        const bytes = 100 * 1024 * 1024 * 1024;
        vi.spyOn(fs.promises, 'statfs').mockResolvedValue({
            bavail: bytes / 4096,
            bsize: 4096,
        } as any);

        const model = new StorageManageModel(dummyLogger, dummyConfig, dummyRecordedManage, dummyVideoFileDB);
        const freeMB = await (model as any).getFreeSizeMB('/dummy/path');

        expect(freeMB).toBe(102400); // exactly 100GB in MB
    });

    it('should catch async spawn error event from limitCmd without crashing', async () => {
        const errorLogSpy = vi.fn();
        dummyLogger = {
            getLogger: () => ({
                system: { info: vi.fn(), error: errorLogSpy, warn: vi.fn(), debug: vi.fn() },
            }),
        };
        dummyConfig = {
            getConfig: () => ({
                recording: {
                    storageCheckIntervalSeconds: 60,
                    directories: [
                        {
                            name: 'recorded',
                            path: '/dummy/recorded',
                            limitThreshold: 102400,
                            limitCmd: '/dummy/limit_cmd',
                            action: 'none',
                        },
                    ],
                },
            }),
        };

        vi.spyOn(fs.promises, 'statfs').mockResolvedValue({
            bavail: (50 * 1024 * 1024 * 1024) / 4096,
            bsize: 4096,
        } as any);
        vi.spyOn(ProcessUtil, 'parseCmdStr').mockReturnValue({ bin: '/dummy/limit_cmd', args: [] });

        const mockChild = new EventEmitter();
        mockSpawn.mockReturnValueOnce(mockChild);

        const model = new StorageManageModel(dummyLogger, dummyConfig, dummyRecordedManage, dummyVideoFileDB);
        await (model as any).check(dummyConfig.getConfig().recording.directories);

        expect(() => mockChild.emit('error', new Error('EACCES'))).not.toThrow();
        expect(errorLogSpy).toHaveBeenCalledWith('limit cmd error: /dummy/limit_cmd');
    });
});
