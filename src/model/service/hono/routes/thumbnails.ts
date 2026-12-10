import * as path from 'node:path';
import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import container from '../../../ModelContainer.js';
import * as api from '../HonoApiUtil.js';
import { NotFoundError } from '../../../error/ApiError.js';
import { thumbnailParamSchema, videoFileParamSchema, createThumbnailQuerySchema } from '../schemas/thumbnails.js';

const app = new Hono()
    // POST /api/thumbnails/cleanup
    .post('/cleanup', async c => {
        const thumbnailApiModel = container.thumbnailApiModel;
        await thumbnailApiModel.fileCleanup();
        return c.json({ code: 200 });
    })
    // POST /api/thumbnails/regenerate
    .post('/regenerate', async c => {
        const thumbnailApiModel = container.thumbnailApiModel;
        await thumbnailApiModel.regenerate();
        return c.json({ code: 200 });
    })
    // POST /api/thumbnails/videos/:videoFileId
    .post(
        '/videos/:videoFileId',
        zValidator('param', videoFileParamSchema),
        zValidator('query', createThumbnailQuerySchema),
        async c => {
            const thumbnailApiModel = container.thumbnailApiModel;
            const { videoFileId } = c.req.valid('param');
            const query = c.req.valid('query');
            let body: { seconds?: number; replace?: boolean } | undefined;
            if (c.req.header('content-type')?.includes('application/json')) {
                body = await c.req.json<{ seconds?: number; replace?: boolean }>().catch(() => undefined);
            }

            const seconds = query.seconds ?? body?.seconds;
            const replace = query.replace ?? body?.replace ?? typeof seconds === 'number';

            await thumbnailApiModel.add(videoFileId, { seconds, replace });
            return c.json({ code: 200 });
        },
    )
    // GET /api/thumbnails/:thumbnailId
    .get('/:thumbnailId', zValidator('param', thumbnailParamSchema), async c => {
        const thumbnailApiModel = container.thumbnailApiModel;
        const { thumbnailId } = c.req.valid('param');

        const filePath = await thumbnailApiModel.getIdFilePath(thumbnailId);
        if (filePath === null) {
            throw new NotFoundError('thumbnail is not Found');
        }
        const ext = path.extname(filePath).toLowerCase();
        const mimeType = ext === '.webp' ? 'image/webp' : ext === '.png' ? 'image/png' : 'image/jpeg';
        return await api.responseFile(c, filePath, mimeType, false);
    })
    // DELETE /api/thumbnails/:thumbnailId
    .delete('/:thumbnailId', zValidator('param', thumbnailParamSchema), async c => {
        const thumbnailApiModel = container.thumbnailApiModel;
        const { thumbnailId } = c.req.valid('param');
        await thumbnailApiModel.delete(thumbnailId);
        return c.json({ code: 200 });
    });

export default app;
