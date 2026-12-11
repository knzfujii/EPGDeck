import { describe, expect, it, vi, beforeEach } from 'vitest';
import IConfigFile from '../../src/model/IConfigFile.js';

const createPoolMock = vi.fn().mockReturnValue({
    end: vi.fn(),
});

vi.mock('mysql2/promise', () => ({
    createPool: createPoolMock,
}));

const { createDrizzleClient } = await import('../../src/db/drizzle.js');

function createMysqlConfig(overrides?: Partial<NonNullable<IConfigFile['database']['mysql']>>): IConfigFile {
    return {
        server: {
            mirakurun: 'http://localhost:40772',
        },
        database: {
            type: 'mysql',
            mysql: {
                host: '127.0.0.1',
                port: 3306,
                user: 'epgdeck',
                password: 'secret',
                database: 'epgdeck',
                ...overrides,
            },
        },
        epg: {
            intervalMinutes: 10,
            replaceEnclosingCharacters: false,
        },
        recording: {} as IConfigFile['recording'],
        encode: {} as IConfigFile['encode'],
    };
}

describe('createDrizzleClient MySQL options', () => {
    beforeEach(() => {
        createPoolMock.mockClear();
    });

    it('defaults allowPublicKeyRetrieval to true and omits ssl when unspecified', () => {
        createDrizzleClient(createMysqlConfig());

        expect(createPoolMock).toHaveBeenCalledTimes(1);
        const options = createPoolMock.mock.calls[0][0];
        expect(options.allowPublicKeyRetrieval).toBe(true);
        expect('ssl' in options).toBe(false);
    });

    it('respects explicit allowPublicKeyRetrieval: false', () => {
        createDrizzleClient(createMysqlConfig({ allowPublicKeyRetrieval: false }));

        expect(createPoolMock).toHaveBeenCalledTimes(1);
        const options = createPoolMock.mock.calls[0][0];
        expect(options.allowPublicKeyRetrieval).toBe(false);
    });

    it('converts ssl: true to empty object and omits ssl when false', () => {
        createDrizzleClient(createMysqlConfig({ ssl: true }));
        expect(createPoolMock.mock.calls[0][0].ssl).toEqual({});

        createDrizzleClient(createMysqlConfig({ ssl: false }));
        expect('ssl' in createPoolMock.mock.calls[1][0]).toBe(false);
    });

    it('passes custom ssl object through to mysql2 pool', () => {
        const customSsl = { rejectUnauthorized: false };
        createDrizzleClient(createMysqlConfig({ ssl: customSsl }));

        expect(createPoolMock.mock.calls[0][0].ssl).toEqual(customSsl);
    });
});
