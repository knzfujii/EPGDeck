import { describe, it, expect, vi, beforeEach } from 'vitest';
import { EventEmitter } from 'events';
import * as childProcess from 'child_process';
import { Hono } from 'hono';
import VideoApiModel from '../../src/model/api/video/VideoApiModel.js';
import { responsePlayList } from '../../src/model/service/hono/HonoApiUtil.js';
import FileUtil from '../../src/util/FileUtil.js';

vi.mock('child_process');

describe('VideoApiModel - getVtt', () => {
    let mockVideoUtil: any;
    let mockConfig: any;
    let videoApiModel: VideoApiModel;

    beforeEach(() => {
        vi.restoreAllMocks();
        vi.clearAllMocks();

        mockVideoUtil = {
            getFullFilePathFromId: vi.fn(),
        };

        mockConfig = {
            getConfig: vi.fn().mockReturnValue({
                encode: {
                    binaries: {
                        ffmpeg: '/usr/bin/ffmpeg',
                    },
                },
            }),
        };

        videoApiModel = new VideoApiModel(
            mockConfig,
            {} as any, // videoFileDB
            {} as any, // recordedDB
            {} as any, // apiUtil
            mockVideoUtil,
            {} as any, // ipc
        );
    });

    it('should return null if file path does not exist', async () => {
        mockVideoUtil.getFullFilePathFromId.mockResolvedValue(null);

        const result = await videoApiModel.getVtt(123);
        expect(result).toBeNull();
    });

    it('should extract WebVTT via FFmpeg and cache the result', async () => {
        const filePath = '/path/to/recorded.mp4';
        mockVideoUtil.getFullFilePathFromId.mockResolvedValue(filePath);
        vi.spyOn(FileUtil, 'stat').mockResolvedValue({ mtimeMs: 1000 } as any);

        const mockStdout = new EventEmitter();
        const mockChild = new EventEmitter() as any;
        mockChild.stdout = mockStdout;

        const spawnSpy = vi.spyOn(childProcess, 'spawn').mockImplementation(() => {
            process.nextTick(() => {
                mockStdout.emit('data', Buffer.from('WEBVTT\n\n00:00:01.000 --> 00:00:05.000\nHello World\n'));
                mockChild.emit('close', 0);
            });
            return mockChild;
        });

        // 初回呼び出し: FFmpeg 実行
        const vtt1 = await videoApiModel.getVtt(1);
        expect(vtt1).toContain('WEBVTT');
        expect(vtt1).toContain('Hello World');
        expect(spawnSpy).toHaveBeenCalledTimes(1);

        // 2回目呼び出し (mtimeMs が同一): キャッシュから返却され、spawn は呼ばれない
        const vtt2 = await videoApiModel.getVtt(1);
        expect(vtt2).toBe(vtt1);
        expect(spawnSpy).toHaveBeenCalledTimes(1);
    });

    it('should return empty WEBVTT header when video has no subtitles or FFmpeg exits with error', async () => {
        const filePath = '/path/to/no_sub.mp4';
        mockVideoUtil.getFullFilePathFromId.mockResolvedValue(filePath);
        vi.spyOn(FileUtil, 'stat').mockResolvedValue({ mtimeMs: 2000 } as any);

        const mockStdout = new EventEmitter();
        const mockChild = new EventEmitter() as any;
        mockChild.stdout = mockStdout;

        vi.spyOn(childProcess, 'spawn').mockImplementation(() => {
            process.nextTick(() => {
                // 字幕ストリームが存在しないため終了コード 1
                mockChild.emit('close', 1);
            });
            return mockChild;
        });

        const vtt = await videoApiModel.getVtt(2);
        expect(vtt).toBe('WEBVTT\n\n');
    });

    it('should return empty WEBVTT header on file stat exception', async () => {
        mockVideoUtil.getFullFilePathFromId.mockResolvedValue('/path/to/corrupt.mp4');
        vi.spyOn(FileUtil, 'stat').mockRejectedValue(new Error('ENOENT'));

        const vtt = await videoApiModel.getVtt(3);
        expect(vtt).toBe('WEBVTT\n\n');
    });

    it('should re-extract WebVTT when file mtimeMs changes', async () => {
        const filePath = '/path/to/recorded.mp4';
        mockVideoUtil.getFullFilePathFromId.mockResolvedValue(filePath);
        const statSpy = vi.spyOn(FileUtil, 'stat');
        statSpy.mockResolvedValueOnce({ mtimeMs: 1000 } as any);

        const mockStdout = new EventEmitter();
        const mockChild = new EventEmitter() as any;
        mockChild.stdout = mockStdout;

        const spawnSpy = vi.spyOn(childProcess, 'spawn').mockImplementation(() => {
            process.nextTick(() => {
                mockStdout.emit('data', Buffer.from('WEBVTT\n\n00:00:01.000 --> 00:00:05.000\nHello First\n'));
                mockChild.emit('close', 0);
            });
            return mockChild;
        });

        const vtt1 = await videoApiModel.getVtt(10);
        expect(vtt1).toContain('Hello First');
        expect(spawnSpy).toHaveBeenCalledTimes(1);

        // mtimeMs が更新された場合
        statSpy.mockResolvedValueOnce({ mtimeMs: 2000 } as any);
        const mockStdout2 = new EventEmitter();
        const mockChild2 = new EventEmitter() as any;
        mockChild2.stdout = mockStdout2;

        spawnSpy.mockImplementation(() => {
            process.nextTick(() => {
                mockStdout2.emit('data', Buffer.from('WEBVTT\n\n00:00:01.000 --> 00:00:05.000\nHello Second\n'));
                mockChild2.emit('close', 0);
            });
            return mockChild2;
        });

        const vtt2 = await videoApiModel.getVtt(10);
        expect(vtt2).toContain('Hello Second');
        expect(spawnSpy).toHaveBeenCalledTimes(2);
    });

    it('should evict oldest entry when cache exceeds 100 entries', async () => {
        mockVideoUtil.getFullFilePathFromId.mockImplementation(async (id: number) => `/path/to/${id}.mp4`);
        vi.spyOn(FileUtil, 'stat').mockResolvedValue({ mtimeMs: 1000 } as any);

        const spawnSpy = vi.spyOn(childProcess, 'spawn').mockImplementation(() => {
            const mockStdout = new EventEmitter();
            const mockChild = new EventEmitter() as any;
            mockChild.stdout = mockStdout;
            process.nextTick(() => {
                mockStdout.emit('data', Buffer.from('WEBVTT\n\n'));
                mockChild.emit('close', 0);
            });
            return mockChild;
        });

        // 102 件登録
        for (let i = 1; i <= 102; i++) {
            await videoApiModel.getVtt(i);
        }
        expect(spawnSpy).toHaveBeenCalledTimes(102);

        // 最初のエントリ (id: 1) は破棄されているため再 spawn される
        await videoApiModel.getVtt(1);
        expect(spawnSpy).toHaveBeenCalledTimes(103);

        // 直近のエントリ (id: 102) はキャッシュされているため spawn は増えない
        await videoApiModel.getVtt(102);
        expect(spawnSpy).toHaveBeenCalledTimes(103);
    });

    it('should ignore stderr stdio and deduplicate concurrent in-flight getVtt requests', async () => {
        mockVideoUtil.getFullFilePathFromId.mockResolvedValue('/path/to/concurrent.mp4');
        vi.spyOn(FileUtil, 'stat').mockResolvedValue({ mtimeMs: 3000 } as any);

        const mockStdout = new EventEmitter();
        const mockChild = new EventEmitter() as any;
        mockChild.stdout = mockStdout;

        let finishSpawn!: () => void;
        const spawnSpy = vi.spyOn(childProcess, 'spawn').mockImplementation(() => {
            finishSpawn = () => {
                mockStdout.emit('data', Buffer.from('WEBVTT\n\n00:00:01.000 --> 00:00:02.000\nShared\n'));
                mockChild.emit('close', 0);
            };
            return mockChild;
        });

        const p1 = videoApiModel.getVtt(50);
        const p2 = videoApiModel.getVtt(50);

        // 両方が in-flight に到達した後に完了させる
        await new Promise(resolve => setTimeout(resolve, 10));
        expect(spawnSpy).toHaveBeenCalledTimes(1);
        expect(spawnSpy).toHaveBeenCalledWith(
            '/usr/bin/ffmpeg',
            ['/path/to/concurrent.mp4', '-map', '0:s:0', '-f', 'webvtt', 'pipe:1'].flatMap((v, i) =>
                i === 0 ? ['-i', v] : [v],
            ),
            expect.objectContaining({
                windowsHide: true,
                stdio: ['ignore', 'pipe', 'ignore'],
            }),
        );

        finishSpawn();
        const [vtt1, vtt2] = await Promise.all([p1, p2]);
        expect(vtt1).toContain('Shared');
        expect(vtt2).toBe(vtt1);
    });

    it('should preserve multibyte UTF-8 characters split across stdout chunks', async () => {
        const filePath = '/path/to/japanese.mp4';
        mockVideoUtil.getFullFilePathFromId.mockResolvedValue(filePath);
        vi.spyOn(FileUtil, 'stat').mockResolvedValue({ mtimeMs: 4000 } as any);

        const expectedVtt = 'WEBVTT\n\n00:00:01.000 --> 00:00:05.000\n日本語字幕テスト\n';
        const fullBuf = Buffer.from(expectedVtt, 'utf-8');
        // マルチバイト文字「日」の途中バイトで分割
        const splitIdx = fullBuf.indexOf(Buffer.from('日本語', 'utf-8')) + 1;
        const chunk1 = fullBuf.subarray(0, splitIdx);
        const chunk2 = fullBuf.subarray(splitIdx);

        const mockStdout = new EventEmitter();
        const mockChild = new EventEmitter() as any;
        mockChild.stdout = mockStdout;
        mockChild.kill = vi.fn();

        vi.spyOn(childProcess, 'spawn').mockImplementation(() => {
            process.nextTick(() => {
                mockStdout.emit('data', chunk1);
                mockStdout.emit('data', chunk2);
                mockChild.emit('close', 0);
            });
            return mockChild;
        });

        const vtt = await videoApiModel.getVtt(60);
        expect(vtt).toBe(expectedVtt);
        expect(vtt).not.toContain('\uFFFD');
    });

    it('should kill hanging FFmpeg process on timeout without poisoning cache', async () => {
        vi.useFakeTimers();
        const filePath = '/path/to/hanging.mp4';
        mockVideoUtil.getFullFilePathFromId.mockResolvedValue(filePath);
        vi.spyOn(FileUtil, 'stat').mockResolvedValue({ mtimeMs: 5000 } as any);

        const killSpy = vi.fn();
        const spawnSpy = vi.spyOn(childProcess, 'spawn').mockImplementation(() => {
            const mockStdout = new EventEmitter();
            const mockChild = new EventEmitter() as any;
            mockChild.stdout = mockStdout;
            mockChild.kill = killSpy;
            return mockChild;
        });

        try {
            const p = videoApiModel.getVtt(70);
            await vi.advanceTimersByTimeAsync(30000);
            const result = await p;

            expect(result).toBe('WEBVTT\n\n');
            expect(killSpy).toHaveBeenCalledWith('SIGKILL');
            expect(spawnSpy).toHaveBeenCalledTimes(1);

            // タイムアウト結果はキャッシュされないため、次回呼び出しで再実行される
            spawnSpy.mockImplementationOnce(() => {
                const mockStdout = new EventEmitter();
                const mockChild = new EventEmitter() as any;
                mockChild.stdout = mockStdout;
                mockChild.kill = vi.fn();
                process.nextTick(() => {
                    mockStdout.emit('data', Buffer.from('WEBVTT\n\n00:00:01.000 --> 00:00:02.000\nRecovered\n'));
                    mockChild.emit('close', 0);
                });
                return mockChild;
            });

            const retryPromise = videoApiModel.getVtt(70);
            await vi.advanceTimersByTimeAsync(0);
            const recovered = await retryPromise;

            expect(spawnSpy).toHaveBeenCalledTimes(2);
            expect(recovered).toContain('Recovered');
        } finally {
            vi.useRealTimers();
        }
    });
});

describe('VideoApiModel - getFullFilePath', () => {
    let mockVideoUtil: any;
    let videoApiModel: VideoApiModel;

    beforeEach(() => {
        mockVideoUtil = {
            getFullFilePathFromId: vi.fn(),
        };

        videoApiModel = new VideoApiModel(
            {} as any, // config
            {} as any, // videoFileDB
            {} as any, // recordedDB
            {} as any, // apiUtil
            mockVideoUtil,
            {} as any, // ipc
        );
    });

    it('should return null when file does not exist', async () => {
        mockVideoUtil.getFullFilePathFromId.mockResolvedValue(null);
        const result = await videoApiModel.getFullFilePath(999);
        expect(result).toBeNull();
    });

    it('should return correct mime type for supported video formats', async () => {
        const testCases = [
            { path: '/path/to/sample.ts', expected: 'video/mp2t' },
            { path: '/path/to/SAMPLE.TS', expected: 'video/mp2t' },
            { path: '/path/to/sample.m2ts', expected: 'video/mp2t' },
            { path: '/path/to/sample.mp4', expected: 'video/mp4' },
            { path: '/path/to/sample.m4v', expected: 'video/mp4' },
            { path: '/path/to/sample.mkv', expected: 'video/x-matroska' },
            { path: '/path/to/sample.webm', expected: 'video/webm' },
            { path: '/path/to/sample.mov', expected: 'video/quicktime' },
        ];

        for (let i = 0; i < testCases.length; i++) {
            const tc = testCases[i];
            mockVideoUtil.getFullFilePathFromId.mockResolvedValue(tc.path);
            const res = await videoApiModel.getFullFilePath(i + 1);
            expect(res).toEqual({
                path: tc.path,
                mime: tc.expected,
            });
        }
    });

    it('should throw error for unknown extensions', async () => {
        mockVideoUtil.getFullFilePathFromId.mockResolvedValue('/path/to/sample.unknown');
        await expect(videoApiModel.getFullFilePath(99)).rejects.toThrow('MimeTypeError');
    });
});

describe('VideoApiModel - getDuration', () => {
    let mockVideoUtil: any;
    let videoApiModel: VideoApiModel;

    beforeEach(() => {
        mockVideoUtil = {
            getFullFilePathFromId: vi.fn(),
            getInfo: vi.fn(),
        };

        videoApiModel = new VideoApiModel(
            {} as any, // config
            {} as any, // videoFileDB
            {} as any, // recordedDB
            {} as any, // apiUtil
            mockVideoUtil,
            {} as any, // ipc
        );
    });

    it('should return duration in seconds from videoUtil.getInfo', async () => {
        mockVideoUtil.getFullFilePathFromId.mockResolvedValue('/path/to/sample.ts');
        mockVideoUtil.getInfo.mockResolvedValue({
            duration: 1800.5,
            size: 1000000,
            bitRate: 15000000,
        });

        const duration = await videoApiModel.getDuration(1);
        expect(duration).toBe(1800.5);
        expect(mockVideoUtil.getFullFilePathFromId).toHaveBeenCalledWith(1);
        expect(mockVideoUtil.getInfo).toHaveBeenCalledWith('/path/to/sample.ts');
    });

    it('should throw error when video file is not found', async () => {
        mockVideoUtil.getFullFilePathFromId.mockResolvedValue(null);
        await expect(videoApiModel.getDuration(999)).rejects.toThrow('VideoFileIsUndefined');
    });
});

describe('VideoApiModel - getM3u8', () => {
    it('should return raw Japanese playlist filename without double URL encoding', async () => {
        const videoFileDB = {
            findId: vi.fn().mockResolvedValue({ id: 1, recordedId: 10, filePath: 'sub/テスト録画.ts' }),
        };
        const recordedDB = {
            findId: vi.fn().mockResolvedValue({ id: 10, name: 'テスト番組', duration: 1800000 }),
        };
        const apiUtil = {
            createM3U8PlayListStr: vi
                .fn()
                .mockReturnValue('#EXTM3U\n#EXTINF: 1800, テスト番組\nhttp://localhost/video'),
        };
        const model = new VideoApiModel(
            {} as any,
            videoFileDB as any,
            recordedDB as any,
            apiUtil as any,
            {} as any,
            {} as any,
        );

        const playlist = await model.getM3u8('localhost:8888', false, 1);
        expect(playlist).not.toBeNull();
        expect(playlist!.name).toBe('テスト録画.ts.m3u8');

        const app = new Hono();
        app.get('/playlist', c => responsePlayList(c, playlist!));
        const res = await app.request('/playlist');
        const disposition = res.headers.get('Content-Disposition') || '';
        expect(disposition).toContain(encodeURIComponent('テスト録画.ts.m3u8'));
        expect(disposition).not.toContain('%25');
    });
});
