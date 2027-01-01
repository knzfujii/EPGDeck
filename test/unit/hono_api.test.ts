import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { describe, expect, it, beforeEach } from 'vitest';
import createHonoApp from '../../src/model/service/hono/createHonoApp.js';
import IConfigFile from '../../src/model/IConfigFile.js';
import ILogger from '../../src/model/ILogger.js';
import container from '../../src/model/ModelContainer.js';

describe('Hono REST API Integration Tests', () => {
    const dummyConfig: IConfigFile = {
        server: {
            port: 8888,
            mirakurun: 'http://localhost:40772',
            apiServers: [],
            isAllowAllCORS: true,
        },
        database: {
            type: 'sqlite',
        },
        log: {
            level: 'info',
            console: true,
            bufferSize: 1000,
        },
        epg: {
            intervalMinutes: 10,
            replaceEnclosingCharacters: true,
        },
        recording: {
            filenameFormat: '%YEAR%_%MONTH%_%DAY%_%HOUR%%MIN%-%TITLE%',
            fileExtension: '.m2ts',
            directories: [{ name: 'recorded', path: '/tmp/recorded' }],
            historyRetentionDays: 90,
            storageCheckIntervalSeconds: 60,
            priority: { conflict: 1, recording: 2, streaming: 0 },
            timeSpecifiedStartMargin: 1,
            timeSpecifiedEndMargin: 2,
            thumbnail: { path: '/tmp/thumbnail', size: '480x270', positionSeconds: 5 },
            dropLog: { path: '/tmp/drop', enabled: true },
            uploadTempDir: '/tmp/upload',
        },
        encode: {
            binaries: { ffmpeg: '/usr/bin/ffmpeg', ffprobe: '/usr/bin/ffprobe' },
            maxProcesses: 4,
            concurrency: 1,
            presets: [],
        },
        streaming: {
            tempDir: '/tmp/streamfiles',
            live: {} as any,
            recorded: {} as any,
        },
    } as any;

    const accessLogs: { level: string; msg: string }[] = [];
    const dummyLog: ILogger = {
        system: { info: () => {}, error: () => {}, warn: () => {}, debug: () => {}, fatal: () => {} },
        access: {
            info: (msg: string) => {
                accessLogs.push({ level: 'info', msg });
            },
            error: (msg: string) => {
                accessLogs.push({ level: 'error', msg });
            },
            warn: (msg: string) => {
                accessLogs.push({ level: 'warn', msg });
            },
            debug: (msg: string) => {
                accessLogs.push({ level: 'debug', msg });
            },
            fatal: () => {},
        },
        stream: { info: () => {}, error: () => {}, warn: () => {}, debug: () => {}, fatal: () => {} },
        encode: { info: () => {}, error: () => {}, warn: () => {}, debug: () => {}, fatal: () => {} },
    } as any;

    const dummyChannels = [
        { id: 1001, serviceId: 1024, name: 'NHK総合', channelType: 'GR', channel: '27' },
        { id: 1002, serviceId: 1032, name: 'NHKEテレ', channelType: 'GR', channel: '26' },
    ];

    const dummyRules = [
        { id: 1, keyword: 'アニメ', isTimeSpecification: false, enable: true },
        { id: 2, keyword: 'ドラマ', isTimeSpecification: false, enable: true },
    ];

    const dummyReserves = [
        { id: 101, name: 'テスト番組1', startAt: 1700000000000, endAt: 1700003600000, isConflict: false },
    ];

    const dummyRecorded = {
        records: [{ id: 1, name: '録画済みアニメ', startAt: 1700000000000, endAt: 1700003600000, isProtected: false }],
        total: 1,
    };

    const dummyStorages = [{ name: 'recorded', total: 1000000000000, used: 400000000000, free: 600000000000 }];

    beforeEach(() => {
        accessLogs.length = 0;

        // DI コンテナへモック API モデルを登録
        const rebindOrBind = (symbol: string, value: any) => {
            if (container.isBound(symbol)) {
                container.rebind(symbol).toConstantValue(value);
            } else {
                container.bind(symbol).toConstantValue(value);
            }
        };

        rebindOrBind('IChannelApiModel', {
            getChannels: async () => dummyChannels,
            getLogo: async () => {
                throw new Error('ChannelLogoNotFound');
            },
        });

        rebindOrBind('IConfigApiModel', {
            getConfig: async () => ({
                port: 8888,
                dbtype: 'sqlite',
                isAllowAllCORS: true,
            }),
        });

        rebindOrBind('IRuleApiModel', {
            gets: async () => ({ rules: dummyRules, total: dummyRules.length }),
            get: async (id: number) => dummyRules.find(r => r.id === id) || null,
        });

        rebindOrBind('IReserveApiModel', {
            gets: async () => ({ reserves: dummyReserves, total: dummyReserves.length }),
            get: async (id: number) => dummyReserves.find(r => r.id === id) || null,
        });

        rebindOrBind('IRecordedApiModel', {
            gets: async () => dummyRecorded,
            get: async (id: number) => dummyRecorded.records.find(r => r.id === id) || null,
        });

        rebindOrBind('IStorageApiModel', {
            getInfo: async () => ({ items: dummyStorages }),
        });

        rebindOrBind('IRecordingApiModel', {
            gets: async () => ({ records: [], total: 0 }),
        });

        rebindOrBind('IVideoApiModel', {
            getFullFilePath: async (id: number) => (id === 1 ? { path: '/tmp/test.mp4', mime: 'video/mp4' } : null),
            getDuration: async (id: number) => {
                if (id === 1) return 120;
                throw new Error('VideoFileIsUndefined');
            },
            getVtt: async (id: number) => {
                if (id === 1) return 'WEBVTT\n\n00:00:01.000 --> 00:00:05.000\nテスト字幕';
                if (id === 999) throw new Error('InternalVttError');
                return null;
            },
        });
    });

    const app = createHonoApp(dummyConfig, dummyLog);

    it('GET /api/channels returns list of broadcast channels', async () => {
        const res = await app.request('/api/channels');
        expect(res.status).toBe(200);
        const data = await res.json();
        expect(Array.isArray(data)).toBe(true);
        expect(data).toHaveLength(2);
        expect(data[0].name).toBe('NHK総合');
    });

    it('GET /api/config returns system configurations', async () => {
        const res = await app.request('/api/config');
        expect(res.status).toBe(200);
        const data = await res.json();
        expect(data).toHaveProperty('port');
        expect(data.dbtype).toBe('sqlite');
    });

    it('GET /api/storages returns disk storage statistics', async () => {
        const res = await app.request('/api/storages');
        expect(res.status).toBe(200);
        const data = await res.json();
        expect(data).toHaveProperty('items');
        expect(data.items[0].name).toBe('recorded');
    });

    it('GET /api/rules returns list of recording rules', async () => {
        const res = await app.request('/api/rules');
        expect(res.status).toBe(200);
        const data = await res.json();
        expect(data).toHaveProperty('rules');
        expect(Array.isArray(data.rules)).toBe(true);
        expect(data.rules).toHaveLength(2);
        expect(data.rules[0].keyword).toBe('アニメ');
    });

    it('GET /api/reserves returns list of reservations', async () => {
        const res = await app.request('/api/reserves');
        expect(res.status).toBe(200);
        const data = await res.json();
        expect(data).toHaveProperty('reserves');
        expect(data.reserves).toHaveLength(1);
    });

    it('POST /api/reserves returns 201 on success', async () => {
        const mockModel = {
            add: async () => 102,
        };
        container.rebind('IReserveApiModel').toConstantValue(mockModel);

        const res = await app.request('/api/reserves', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ programId: 12345 }),
        });
        expect(res.status).toBe(201);
        const data = await res.json();
        expect(data.reserveId).toBe(102);
    });

    it('POST /api/reserves returns 409 Conflict with message when program is already reserved', async () => {
        const mockModel = {
            add: async () => {
                throw new Error('ReservationManageModelReservedError');
            },
        };
        container.rebind('IReserveApiModel').toConstantValue(mockModel);

        const res = await app.request('/api/reserves', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ programId: 12345 }),
        });
        expect(res.status).toBe(409);
        const data = await res.json();
        expect(data.message).toBe('この番組はすでに予約されています');
        expect(data.code).toBe(409);
    });

    it('POST /api/reserves returns 409 Conflict when reservation conflicts', async () => {
        const mockModel = {
            add: async () => {
                throw new Error('ReservationManageModelAddReserveConflict');
            },
        };
        container.rebind('IReserveApiModel').toConstantValue(mockModel);

        const res = await app.request('/api/reserves', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ programId: 12345 }),
        });
        expect(res.status).toBe(409);
        const data = await res.json();
        expect(data.message).toBe('予約が他の録画と重複・競合しています');
        expect(data.code).toBe(409);
    });

    it('GET /api/recorded returns recorded programs archive with pagination', async () => {
        const res = await app.request('/api/recorded?isHalfWidth=true&limit=10&offset=0');
        expect(res.status).toBe(200);
        const data = await res.json();
        expect(data).toHaveProperty('records');
        expect(data).toHaveProperty('total');
        expect(data.total).toBe(1);
        expect(data.records[0].name).toBe('録画済みアニメ');
    });

    it('GET /api/recorded handles filter query parameters (startAt, endAt, genre, keyword)', async () => {
        let capturedOption: any = null;
        const mockModel = {
            gets: async (opt: any) => {
                capturedOption = opt;
                return dummyRecorded;
            },
            get: async () => null,
        };
        container.rebind('IRecordedApiModel').toConstantValue(mockModel);

        const res = await app.request(
            '/api/recorded?isHalfWidth=true&genre=7&keyword=アニメ&startAt=1700000000000&endAt=1700003600000',
        );
        expect(res.status).toBe(200);
        expect(capturedOption).not.toBeNull();
        expect(capturedOption.genre).toBe(7);
        expect(capturedOption.keyword).toBe('アニメ');
        expect(capturedOption.startAt).toBe(1700000000000);
        expect(capturedOption.endAt).toBe(1700003600000);
        expect(capturedOption.hasOriginalFile).toBeUndefined();
    });

    it('GET /api/recorded handles hasOriginalFile query parameter', async () => {
        let capturedOption: any = null;
        const mockModel = {
            gets: async (opt: any) => {
                capturedOption = opt;
                return dummyRecorded;
            },
            get: async () => null,
        };
        container.rebind('IRecordedApiModel').toConstantValue(mockModel);

        // hasOriginalFile=true
        const resTrue = await app.request('/api/recorded?isHalfWidth=true&hasOriginalFile=true');
        expect(resTrue.status).toBe(200);
        expect(capturedOption.hasOriginalFile).toBe(true);

        // hasOriginalFile=false
        const resFalse = await app.request('/api/recorded?isHalfWidth=true&hasOriginalFile=false');
        expect(resFalse.status).toBe(200);
        expect(capturedOption.hasOriginalFile).toBe(false);
    });

    it('GET /api/videos/:videoFileId/vtt returns WebVTT subtitle track', async () => {
        const res = await app.request('/api/videos/1/vtt');
        expect(res.status).toBe(200);
        expect(res.headers.get('Content-Type')).toBe('text/vtt; charset=utf-8');
        const text = await res.text();
        expect(text).toContain('WEBVTT');
        expect(text).toContain('テスト字幕');
    });

    it('GET /api/videos/:videoFileId/vtt returns 404 when video is not found', async () => {
        const res = await app.request('/api/videos/2/vtt');
        expect(res.status).toBe(404);
        const data = await res.json();
        expect(data.message).toBe('video file is not found');
    });

    it('GET /api/videos/:videoFileId/vtt returns 500 when error occurs', async () => {
        const res = await app.request('/api/videos/999/vtt');
        expect(res.status).toBe(500);
        const data = await res.json();
        expect(data.errors).toBe('InternalVttError');
    });

    it('GET /api/videos/:videoFileId/duration returns video duration', async () => {
        const res = await app.request('/api/videos/1/duration');
        expect(res.status).toBe(200);
        const data = await res.json();
        expect(data).toEqual({ duration: 120 });
    });

    it('GET /api/videos/:videoFileId/duration returns 404 when video is not found', async () => {
        const res = await app.request('/api/videos/2/duration');
        expect(res.status).toBe(404);
        const data = await res.json();
        expect(data.message).toBe('video file is not found');
    });

    it('GET /api/recording returns currently active recordings', async () => {
        const res = await app.request('/api/recording');
        expect(res.status).toBe(200);
        const data = await res.json();
        expect(data).toHaveProperty('records');
    });

    it('returns standard headers including no-cache on JSON responses', async () => {
        const res = await app.request('/api/version');
        expect(res.headers.get('Pragma')).toBe('no-cache');
        expect(res.headers.get('Cache-Control')).toContain('no-cache');
    });

    it('applies no-cache headers to any JSON response via middleware even if c.json() is used directly', async () => {
        const res = await app.request('/api/config');
        expect(res.headers.get('Pragma')).toBe('no-cache');
        expect(res.headers.get('Cache-Control')).toBe('private, no-cache, no-store, must-revalidate');
        expect(res.headers.get('Expires')).toBe('-1');
    });

    it('records accurate 200 status code in access log for successful request', async () => {
        accessLogs.length = 0;
        const res = await app.request('/api/version');
        expect(res.status).toBe(200);
        expect(accessLogs.some(log => log.level === 'debug' && log.msg.startsWith('GET /api/version 200'))).toBe(true);
    });

    it('records accurate 404 status code in access log when resource is not found', async () => {
        accessLogs.length = 0;
        const res = await app.request('/api/videos/2/vtt');
        expect(res.status).toBe(404);
        expect(accessLogs.some(log => log.level === 'warn' && log.msg.startsWith('GET /api/videos/2/vtt 404'))).toBe(
            true,
        );
    });

    it('records accurate 500 status code in access log when unhandled error occurs', async () => {
        accessLogs.length = 0;
        const res = await app.request('/api/videos/999/vtt');
        expect(res.status).toBe(500);
        expect(accessLogs.some(log => log.level === 'error' && log.msg.startsWith('GET /api/videos/999/vtt 500'))).toBe(
            true,
        );
    });

    it('does not expose project root under /streamfiles when streaming.tempDir is empty', async () => {
        const emptyTempDirConfig = {
            ...dummyConfig,
            streaming: {
                ...dummyConfig.streaming,
                tempDir: '',
            },
        } as any;
        const appWithEmptyStreamDir = createHonoApp(emptyTempDirConfig, dummyLog);
        const res = await appWithEmptyStreamDir.request('/streamfiles/package.json');
        expect(res.status).toBe(404);
    });

    it('POST /api/videos/upload removes temp file when addUploadedVideoFile fails', async () => {
        const uploadTempDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'epgdeck-upload-test-'));
        try {
            const uploadConfig = {
                ...dummyConfig,
                recording: {
                    ...dummyConfig.recording,
                    uploadTempDir,
                },
            } as any;
            container.rebind('IRecordedApiModel').toConstantValue({
                gets: async () => dummyRecorded,
                get: async (id: number) => dummyRecorded.records.find(r => r.id === id) || null,
                addUploadedVideoFile: async () => {
                    throw new Error('AddUploadedFailed');
                },
            });

            const uploadApp = createHonoApp(uploadConfig, dummyLog);
            const formData = new FormData();
            formData.append('recordedId', '1');
            formData.append('parentDirectoryName', 'recorded');
            formData.append('viewName', 'MP4');
            formData.append('fileType', 'encoded');
            formData.append('file', new File(['dummy video bytes'], 'test.mp4', { type: 'video/mp4' }));

            const res = await uploadApp.request('/api/videos/upload', {
                method: 'POST',
                body: formData,
            });
            expect(res.status).toBe(500);

            const remainingFiles = await fs.promises.readdir(uploadTempDir);
            expect(remainingFiles).toEqual([]);
        } finally {
            await fs.promises.rm(uploadTempDir, { recursive: true, force: true });
        }
    });
});
