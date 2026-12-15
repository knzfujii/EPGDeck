import { describe, expect, it, vi } from 'vitest';
import createHonoApp from '../../src/model/service/hono/createHonoApp.js';
import IConfigFile from '../../src/model/IConfigFile.js';
import ILogger from '../../src/model/ILogger.js';

describe('Hono Server Endpoints', () => {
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

    const dummyLog: ILogger = {
        system: { info: () => {}, error: () => {}, warn: () => {}, debug: () => {}, fatal: () => {} },
        access: { info: () => {}, error: () => {}, warn: () => {}, debug: () => {}, fatal: () => {} },
        stream: { info: () => {}, error: () => {}, warn: () => {}, debug: () => {}, fatal: () => {} },
        encode: { info: () => {}, error: () => {}, warn: () => {}, debug: () => {}, fatal: () => {} },
    } as any;

    const app = createHonoApp(dummyConfig, dummyLog);

    it('GET /api/version returns version info', async () => {
        const res = await app.request('/api/version');
        expect(res.status).toBe(200);
        const data = await res.json();
        expect(data).toHaveProperty('version');
    });

    it('GET /api/docs returns OpenAPI json specification', async () => {
        const res = await app.request('/api/docs');
        expect(res.status).toBe(200);
        const data = await res.json();
        expect(data).toHaveProperty('openapi');
        expect(data.openapi).toBe('3.0.1');
    });

    it('GET /api-docs returns Swagger UI html', async () => {
        const res = await app.request('/api-docs');
        expect(res.status).toBe(200);
        const text = await res.text();
        expect(text).toContain('SwaggerUIBundle');
    });

    it('GET /api/debug redirects to Swagger UI', async () => {
        const res = await app.request('/api/debug');
        expect(res.status).toBe(302);
        expect(res.headers.get('location')).toBe('/api-docs/?url=/api/docs');
    });

    it('OPTIONS /api/version returns CORS headers when isAllowAllCORS is true', async () => {
        const res = await app.request('/api/version', {
            method: 'OPTIONS',
            headers: {
                Origin: 'http://example.com',
                'Access-Control-Request-Method': 'GET',
            },
        });
        expect(res.headers.get('access-control-allow-origin')).toBe('*');
    });

    it('does not return CORS headers when isAllowAllCORS is false', async () => {
        const noCorsConfig = {
            ...dummyConfig,
            server: { ...dummyConfig.server, isAllowAllCORS: false },
        };
        const noCorsApp = createHonoApp(noCorsConfig, dummyLog);
        const res = await noCorsApp.request('/api/version', {
            method: 'OPTIONS',
            headers: {
                Origin: 'http://example.com',
                'Access-Control-Request-Method': 'GET',
            },
        });
        expect(res.headers.get('access-control-allow-origin')).toBeNull();
    });

    it('returns 404 for missing static file asset with extension', async () => {
        const res = await app.request('/assets/nonexistent-file.js');
        expect(res.status).toBe(404);
    });

    it('falls back to index.html for SPA page routes', async () => {
        const res = await app.request('/reserves');
        expect(res.status).toBe(200);
        const html = await res.text();
        expect(html.toLowerCase()).toContain('<!doctype html>');
    });

    it('logs 404 responses at info level and other 4xx responses at warn level', async () => {
        const spyLog: ILogger = {
            system: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn(), fatal: vi.fn() },
            access: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn(), fatal: vi.fn() },
            stream: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn(), fatal: vi.fn() },
            encode: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn(), fatal: vi.fn() },
        } as any;
        const spyApp = createHonoApp(dummyConfig, spyLog);

        const notFoundRes = await spyApp.request('/assets/nonexistent-file.js');
        expect(notFoundRes.status).toBe(404);
        expect(spyLog.access.info).toHaveBeenCalledWith(expect.stringContaining('GET /assets/nonexistent-file.js 404'));
        expect(spyLog.access.warn).not.toHaveBeenCalled();

        const badReqRes = await spyApp.request('/api/dropLogs/invalid-id');
        expect(badReqRes.status).toBe(400);
        expect(spyLog.access.warn).toHaveBeenCalledWith(expect.stringContaining('GET /api/dropLogs/invalid-id 400'));
    });
});
