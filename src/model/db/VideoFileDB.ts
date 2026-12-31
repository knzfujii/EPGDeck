import { and, asc, desc, eq, like } from 'drizzle-orm';
import * as apid from '../../../api.js';
import VideoFile from '../../db/entities/VideoFile.js';
import IPromiseRetry from '../IPromiseRetry.js';
import { DrizzleHelper } from './DrizzleHelper.js';
import IDrizzleOperator from './IDrizzleOperator.js';
import IVideoFileDB, { UpdateFilePathOption } from './IVideoFileDB.js';

export default class VideoFileDB implements IVideoFileDB {
    private drizzleOp: IDrizzleOperator;
    private promiseRetry: IPromiseRetry;

    constructor(drizzleOp: IDrizzleOperator, promiseRetry: IPromiseRetry) {
        this.drizzleOp = drizzleOp;
        this.promiseRetry = promiseRetry;
    }

    /**
     * バックアップから復元
     */
    public async restore(items: VideoFile[]): Promise<void> {
        const client = this.drizzleOp.getDB();

        await this.promiseRetry.run(async () => {
            const { db, schema } = client;
            await (db as any).transaction(async (tx: any) => {
                await tx.delete(schema.videoFiles);
                const CHUNK_SIZE = 300;
                for (let i = 0; i < items.length; i += CHUNK_SIZE) {
                    const chunk = items.slice(i, i + CHUNK_SIZE).map(item => ({
                        id: item.id,
                        recordedId: item.recordedId,
                        parentDirectoryName: item.parentDirectoryName,
                        filePath: item.filePath,
                        type: item.type,
                        name: item.name,
                        size: item.size,
                    }));
                    if (chunk.length > 0) {
                        await tx.insert(schema.videoFiles).values(chunk);
                    }
                }
            });
        });
    }

    /**
     * ビデオファイル情報を 1 件挿入
     */
    public async insertOnce(videoFile: VideoFile): Promise<apid.VideoFileId> {
        const client = this.drizzleOp.getDB();

        return await this.promiseRetry.run(async () => {
            const { db, schema } = client;
            const result = await (db as any).insert(schema.videoFiles).values({
                recordedId: videoFile.recordedId,
                parentDirectoryName: videoFile.parentDirectoryName,
                filePath: videoFile.filePath,
                type: videoFile.type,
                name: videoFile.name,
                size: videoFile.size,
            });
            return DrizzleHelper.getInsertId(client.type, result);
        });
    }

    /**
     * ファイルパスを更新
     */
    public async updateFilePath(option: UpdateFilePathOption): Promise<void> {
        const client = this.drizzleOp.getDB();

        await this.promiseRetry.run(async () => {
            const values = {
                parentDirectoryName: option.parentDirectoryName,
                filePath: option.filePath,
            };
            const { db, schema } = client;
            await (db as any).update(schema.videoFiles).set(values).where(eq(schema.videoFiles.id, option.videoFileId));
        });
    }

    /**
     * ファイルサイズを更新
     */
    public async updateSize(videoFileId: apid.VideoFileId, size: number): Promise<void> {
        const client = this.drizzleOp.getDB();

        await this.promiseRetry.run(async () => {
            const { db, schema } = client;
            await (db as any).update(schema.videoFiles).set({ size }).where(eq(schema.videoFiles.id, videoFileId));
        });
    }

    /**
     * ビデオファイル情報を 1 件削除
     */
    public async deleteOnce(videoFileId: apid.VideoFileId): Promise<void> {
        const client = this.drizzleOp.getDB();

        await this.promiseRetry.run(async () => {
            const { db, schema } = client;
            await (db as any).delete(schema.videoFiles).where(eq(schema.videoFiles.id, videoFileId));
        });
    }

    /**
     * recordedId を指定してビデオファイル情報を削除
     */
    public async deleteRecordedId(recordedId: apid.RecordedId): Promise<void> {
        const client = this.drizzleOp.getDB();

        await this.promiseRetry.run(async () => {
            const { db, schema } = client;
            await (db as any).delete(schema.videoFiles).where(eq(schema.videoFiles.recordedId, recordedId));
        });
    }

    /**
     * videoFileId を指定してビデオファイル情報を取得
     */
    public async findId(videoFileId: apid.VideoFileId): Promise<VideoFile | null> {
        const client = this.drizzleOp.getDB();

        return await this.promiseRetry.run(async () => {
            const { db, schema } = client;
            const rows = await (db as any)
                .select()
                .from(schema.videoFiles)
                .where(eq(schema.videoFiles.id, videoFileId));
            if (rows.length === 0) return null;
            return this.toEntity(rows[0]);
        });
    }

    /**
     * 全件取得
     */
    public async findAll(): Promise<VideoFile[]> {
        const client = this.drizzleOp.getDB();

        return await this.promiseRetry.run(async () => {
            const { db, schema } = client;
            const rows = await (db as any).select().from(schema.videoFiles);
            return rows.map((r: any) => this.toEntity(r));
        });
    }

    /**
     * 最新のエンコード済みビデオファイルを取得（有効な録画に紐づくレコードのみ）
     */
    public async findRecentEncoded(limit: number): Promise<VideoFile[]> {
        if (limit <= 0) {
            return [];
        }

        const client = this.drizzleOp.getDB();

        return await this.promiseRetry.run(async () => {
            const { db, schema } = client;
            const rows = await (db as any)
                .select({
                    id: schema.videoFiles.id,
                    parentDirectoryName: schema.videoFiles.parentDirectoryName,
                    filePath: schema.videoFiles.filePath,
                    type: schema.videoFiles.type,
                    name: schema.videoFiles.name,
                    size: schema.videoFiles.size,
                    recordedId: schema.videoFiles.recordedId,
                })
                .from(schema.videoFiles)
                .innerJoin(schema.recorded, eq(schema.videoFiles.recordedId, schema.recorded.id))
                .where(eq(schema.videoFiles.type, 'encoded'))
                .orderBy(desc(schema.videoFiles.id))
                .limit(limit);
            return rows.map((r: any) => this.toEntity(r));
        });
    }

    /**
     * 親ディレクトリ名とファイルパス（部分一致）で検索
     */
    public async findByParentAndQuery(parentDirectoryName: string, query: string): Promise<VideoFile[]> {
        const client = this.drizzleOp.getDB();

        return await this.promiseRetry.run(async () => {
            const { db, schema } = client;
            const rows = await (db as any)
                .select()
                .from(schema.videoFiles)
                .where(
                    and(
                        eq(schema.videoFiles.parentDirectoryName, parentDirectoryName),
                        like(schema.videoFiles.filePath, `%${query}%`),
                    ),
                );
            return rows.map((r: any) => this.toEntity(r));
        });
    }

    /**
     * 指定された親ディレクトリ内の最古の未保護・非録画中ビデオファイルを取得
     */
    public async findOldByParentDirectoryName(parentDirectoryName: string): Promise<VideoFile | null> {
        const client = this.drizzleOp.getDB();

        return await this.promiseRetry.run(async () => {
            const { db, schema } = client;
            const rows = await (db as any)
                .select({
                    id: schema.videoFiles.id,
                    parentDirectoryName: schema.videoFiles.parentDirectoryName,
                    filePath: schema.videoFiles.filePath,
                    type: schema.videoFiles.type,
                    name: schema.videoFiles.name,
                    size: schema.videoFiles.size,
                    recordedId: schema.videoFiles.recordedId,
                })
                .from(schema.videoFiles)
                .innerJoin(schema.recorded, eq(schema.videoFiles.recordedId, schema.recorded.id))
                .where(
                    and(
                        eq(schema.videoFiles.parentDirectoryName, parentDirectoryName),
                        eq(schema.recorded.isProtected, false),
                        eq(schema.recorded.isRecording, false),
                    ),
                )
                .orderBy(asc(schema.recorded.startAt), asc(schema.recorded.id), asc(schema.videoFiles.id))
                .limit(1);
            if (rows.length === 0) return null;
            return this.toEntity(rows[0]);
        });
    }

    private toEntity(row: any): VideoFile {
        const entity = new VideoFile();
        entity.id = row.id;
        entity.parentDirectoryName = row.parentDirectoryName;
        entity.filePath = row.filePath;
        entity.type = row.type;
        entity.name = row.name;
        entity.size = row.size;
        entity.recordedId = row.recordedId;
        return entity;
    }
}
