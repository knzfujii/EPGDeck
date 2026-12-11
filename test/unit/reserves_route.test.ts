import { beforeEach, describe, expect, it, vi } from 'vitest';
import container from '../../src/model/ModelContainer.js';
import reservesApp from '../../src/model/service/hono/routes/reserves.js';

describe('Reserves Hono Route DELETE Endpoints (Hono v5 JSON compatibility)', () => {
    let mockReserveApi: {
        cancel: ReturnType<typeof vi.fn>;
        removeSkip: ReturnType<typeof vi.fn>;
        removeOverlap: ReturnType<typeof vi.fn>;
    };

    beforeEach(() => {
        mockReserveApi = {
            cancel: vi.fn().mockResolvedValue(undefined),
            removeSkip: vi.fn().mockResolvedValue(undefined),
            removeOverlap: vi.fn().mockResolvedValue(undefined),
        };
        vi.spyOn(container, 'reserveApiModel', 'get').mockReturnValue(mockReserveApi as any);
    });

    it('DELETE /:reserveId returns 200 JSON without throwing on void result', async () => {
        const res = await reservesApp.request('/123', { method: 'DELETE' });
        expect(res.status).toBe(200);
        expect(await res.json()).toEqual({ code: 200 });
        expect(mockReserveApi.cancel).toHaveBeenCalledWith(123);
    });

    it('DELETE /:reserveId/skip returns 200 JSON without throwing on void result', async () => {
        const res = await reservesApp.request('/456/skip', { method: 'DELETE' });
        expect(res.status).toBe(200);
        expect(await res.json()).toEqual({ code: 200 });
        expect(mockReserveApi.removeSkip).toHaveBeenCalledWith(456);
    });

    it('DELETE /:reserveId/overlap returns 200 JSON without throwing on void result', async () => {
        const res = await reservesApp.request('/789/overlap', { method: 'DELETE' });
        expect(res.status).toBe(200);
        expect(await res.json()).toEqual({ code: 200 });
        expect(mockReserveApi.removeOverlap).toHaveBeenCalledWith(789);
    });
});
