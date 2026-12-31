import * as fs from 'fs';
import * as path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import FileUtil from '../../src/util/FileUtil.js';
import HLSFileDeleterModel from '../../src/model/service/stream/util/HLSFileDeleterModel.js';

describe('HLSFileDeleterModel Tests', () => {
    let dummyLogger: any;
    let mockStreamLog: any;
    let model: HLSFileDeleterModel;
    const testTempDir = path.join(__dirname, 'test_hls_temp');

    beforeEach(async () => {
        mockStreamLog = {
            info: vi.fn(),
            error: vi.fn(),
            warn: vi.fn(),
            debug: vi.fn(),
            fatal: vi.fn(),
        };
        dummyLogger = {
            getLogger: () => ({
                stream: mockStreamLog,
            }),
        };

        await FileUtil.mkdir(testTempDir);
        model = new HLSFileDeleterModel(dummyLogger);
    });

    afterEach(async () => {
        await fs.promises.rm(testTempDir, { recursive: true, force: true });
    });

    it('throws HLSFileDeleterOptionIsNull when option is not set', async () => {
        await expect(model.deleteAllFiles()).rejects.toThrow('HLSFileDeleterOptionIsNull');
    });

    it('deletes only exact target stream files and keeps prefixed stream IDs and .gitkeep', async () => {
        // テスト用ファイルの作成
        const gitkeep = path.join(testTempDir, '.gitkeep');
        const stream1M3u8 = path.join(testTempDir, 'stream1.m3u8');
        const stream1ChildM3u8 = path.join(testTempDir, 'stream1-child.m3u8');
        const stream1Ts0 = path.join(testTempDir, 'stream1-000000000.ts');
        const stream1Ts1 = path.join(testTempDir, 'stream1-000000001.ts');
        const stream1UnderscoreTs = path.join(testTempDir, 'stream1_0.ts');
        const stream10M3u8 = path.join(testTempDir, 'stream10.m3u8');
        const stream10Ts0 = path.join(testTempDir, 'stream10-000000000.ts');
        const stream11Ts = path.join(testTempDir, 'stream11.ts');
        const stream2M3u8 = path.join(testTempDir, 'stream2.m3u8');

        await FileUtil.writeFile(gitkeep, '');
        await FileUtil.writeFile(stream1M3u8, '#EXTM3U');
        await FileUtil.writeFile(stream1ChildM3u8, '#EXTM3U');
        await FileUtil.writeFile(stream1Ts0, 'dummy ts');
        await FileUtil.writeFile(stream1Ts1, 'dummy ts');
        await FileUtil.writeFile(stream1UnderscoreTs, 'dummy ts');
        await FileUtil.writeFile(stream10M3u8, '#EXTM3U');
        await FileUtil.writeFile(stream10Ts0, 'dummy ts');
        await FileUtil.writeFile(stream11Ts, 'dummy ts');
        await FileUtil.writeFile(stream2M3u8, '#EXTM3U');

        model.setOption({
            streamId: 1,
            streamFilePath: testTempDir,
        });

        await model.deleteAllFiles();

        // stream1 のファイルのみ削除されること
        expect(fs.existsSync(stream1M3u8)).toBe(false);
        expect(fs.existsSync(stream1ChildM3u8)).toBe(false);
        expect(fs.existsSync(stream1Ts0)).toBe(false);
        expect(fs.existsSync(stream1Ts1)).toBe(false);
        expect(fs.existsSync(stream1UnderscoreTs)).toBe(false);

        // .gitkeep および stream10 / stream11 / stream2 のファイルは維持されること
        expect(fs.existsSync(gitkeep)).toBe(true);
        expect(fs.existsSync(stream10M3u8)).toBe(true);
        expect(fs.existsSync(stream10Ts0)).toBe(true);
        expect(fs.existsSync(stream11Ts)).toBe(true);
        expect(fs.existsSync(stream2M3u8)).toBe(true);

        expect(mockStreamLog.info).toHaveBeenCalledWith('delete all hls files: 1');
        expect(mockStreamLog.debug).toHaveBeenCalledWith('deleted stream1.m3u8');
        expect(mockStreamLog.debug).toHaveBeenCalledWith('deleted stream1-child.m3u8');
        expect(mockStreamLog.debug).toHaveBeenCalledWith('deleted stream1-000000000.ts');
        expect(mockStreamLog.debug).toHaveBeenCalledWith('deleted stream1-000000001.ts');
        expect(mockStreamLog.debug).toHaveBeenCalledWith('deleted stream1_0.ts');
    });

    it('safely completes when directory has no matching files', async () => {
        const stream2M3u8 = path.join(testTempDir, 'stream2.m3u8');
        await FileUtil.writeFile(stream2M3u8, '#EXTM3U');

        model.setOption({
            streamId: 99,
            streamFilePath: testTempDir,
        });

        await model.deleteAllFiles();

        expect(fs.existsSync(stream2M3u8)).toBe(true);
        expect(mockStreamLog.info).toHaveBeenCalledWith('delete all hls files: 99');
    });

    it('safely handles already deleted files (ENOENT) without throwing', async () => {
        model.setOption({
            streamId: 1,
            streamFilePath: testTempDir,
        });

        // readDir detects file, but file is removed before unlink (simulating ffmpeg/external removal)
        vi.spyOn(FileUtil, 'readDir').mockResolvedValueOnce(['stream1-000000000.ts']);

        await expect(model.deleteAllFiles()).resolves.not.toThrow();
        expect(mockStreamLog.warn).not.toHaveBeenCalled();
    });
});
