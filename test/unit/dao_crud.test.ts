import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import { beforeEach, describe, expect, it } from 'vitest';
import * as sqliteSchema from '../../src/db/schema/sqlite/index.js';
import Recorded from '../../src/db/entities/Recorded.js';
import Reserve from '../../src/db/entities/Reserve.js';
import VideoFile from '../../src/db/entities/VideoFile.js';
import RecordedDB from '../../src/model/db/RecordedDB.js';
import ReserveDB from '../../src/model/db/ReserveDB.js';
import RuleDB from '../../src/model/db/RuleDB.js';
import ChannelDB from '../../src/model/db/ChannelDB.js';
import VideoFileDB from '../../src/model/db/VideoFileDB.js';
import IDrizzleOperator from '../../src/model/db/IDrizzleOperator.js';
import IPromiseRetry from '../../src/model/IPromiseRetry.js';
import * as apid from '../../api.js';

describe('Drizzle ORM DAO CRUD & Query Operations Tests', () => {
    let client: ReturnType<typeof createClient>;
    let db: ReturnType<typeof drizzle>;
    let recordedDB: RecordedDB;
    let reserveDB: ReserveDB;
    let ruleDB: RuleDB;
    let channelDB: ChannelDB;
    let videoFileDB: VideoFileDB;

    const dummyRetry: IPromiseRetry = {
        run: async <T>(fn: () => Promise<T>) => await fn(),
    } as any;

    beforeEach(async () => {
        client = createClient({ url: 'file::memory:?cache=shared' });
        db = drizzle(client, { schema: sqliteSchema });

        // 各テーブルを個別に作成
        await client.execute(`
            CREATE TABLE IF NOT EXISTS channel (
                id INTEGER PRIMARY KEY,
                serviceId INTEGER NOT NULL,
                networkId INTEGER NOT NULL,
                name TEXT NOT NULL,
                halfWidthName TEXT NOT NULL,
                remoteControlKeyId INTEGER,
                hasLogoData INTEGER NOT NULL DEFAULT 0,
                channelTypeId INTEGER NOT NULL,
                channelType TEXT NOT NULL,
                channel TEXT NOT NULL,
                type INTEGER
            );
        `);
        await client.execute(`
            CREATE TABLE IF NOT EXISTS recorded (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                reserveId INTEGER,
                ruleId INTEGER,
                programId INTEGER,
                channelId INTEGER NOT NULL,
                isProtected INTEGER NOT NULL DEFAULT 0,
                startAt INTEGER NOT NULL,
                endAt INTEGER NOT NULL,
                duration INTEGER NOT NULL,
                name TEXT NOT NULL,
                halfWidthName TEXT NOT NULL,
                description TEXT,
                halfWidthDescription TEXT,
                extended TEXT,
                halfWidthExtended TEXT,
                rawExtended TEXT,
                rawHalfWidthExtended TEXT,
                genre1 INTEGER,
                subGenre1 INTEGER,
                genre2 INTEGER,
                subGenre2 INTEGER,
                genre3 INTEGER,
                subGenre3 INTEGER,
                videoType TEXT,
                videoResolution TEXT,
                videoStreamContent INTEGER,
                videoComponentType INTEGER,
                audioSamplingRate INTEGER,
                audioComponentType INTEGER,
                isRecording INTEGER NOT NULL,
                dropLogFileId INTEGER UNIQUE
            );
        `);
        await client.execute(`
            CREATE TABLE IF NOT EXISTS reserve (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                updateTime INTEGER NOT NULL,
                ruleId INTEGER,
                ruleUpdateCnt INTEGER,
                isSkip INTEGER NOT NULL DEFAULT 0,
                isConflict INTEGER NOT NULL DEFAULT 0,
                priority INTEGER NOT NULL DEFAULT 5,
                allowEndLack INTEGER NOT NULL DEFAULT 0,
                tags TEXT,
                isOverlap INTEGER NOT NULL DEFAULT 0,
                isIgnoreOverlap INTEGER NOT NULL DEFAULT 0,
                isTimeSpecified INTEGER NOT NULL DEFAULT 0,
                parentDirectoryName TEXT,
                directory TEXT,
                recordedFormat TEXT,
                encodeMode1 TEXT,
                encodeParentDirectoryName1 TEXT,
                encodeDirectory1 TEXT,
                encodeMode2 TEXT,
                encodeParentDirectoryName2 TEXT,
                encodeDirectory2 TEXT,
                encodeMode3 TEXT,
                encodeParentDirectoryName3 TEXT,
                encodeDirectory3 TEXT,
                isDeleteOriginalAfterEncode INTEGER NOT NULL DEFAULT 0,
                programId INTEGER,
                programUpdateTime INTEGER,
                channelId INTEGER NOT NULL,
                channel TEXT NOT NULL,
                channelType TEXT NOT NULL,
                startAt INTEGER NOT NULL,
                endAt INTEGER NOT NULL,
                name TEXT,
                halfWidthName TEXT,
                shortName TEXT,
                description TEXT,
                halfWidthDescription TEXT,
                extended TEXT,
                halfWidthExtended TEXT,
                rawExtended TEXT,
                rawHalfWidthExtended TEXT,
                genre1 INTEGER,
                subGenre1 INTEGER,
                genre2 INTEGER,
                subGenre2 INTEGER,
                genre3 INTEGER,
                subGenre3 INTEGER,
                videoType TEXT,
                videoResolution TEXT,
                videoStreamContent INTEGER,
                videoComponentType INTEGER,
                audioSamplingRate INTEGER,
                audioComponentType INTEGER,
                isEventRelay INTEGER NOT NULL DEFAULT 0
            );
        `);
        await client.execute(`
            CREATE TABLE IF NOT EXISTS rule (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                updateCnt INTEGER NOT NULL DEFAULT 0,
                isTimeSpecification INTEGER NOT NULL DEFAULT 0,
                keyword TEXT,
                halfWidthKeyword TEXT,
                ignoreKeyword TEXT,
                halfWidthIgnoreKeyword TEXT,
                keyCS INTEGER NOT NULL DEFAULT 0,
                keyRegExp INTEGER NOT NULL DEFAULT 0,
                name INTEGER NOT NULL DEFAULT 0,
                description INTEGER NOT NULL DEFAULT 0,
                extended INTEGER NOT NULL DEFAULT 0,
                ignoreKeyCS INTEGER NOT NULL DEFAULT 0,
                ignoreKeyRegExp INTEGER NOT NULL DEFAULT 0,
                ignoreName INTEGER NOT NULL DEFAULT 0,
                ignoreDescription INTEGER NOT NULL DEFAULT 0,
                ignoreExtended INTEGER NOT NULL DEFAULT 0,
                GR INTEGER NOT NULL DEFAULT 0,
                BS INTEGER NOT NULL DEFAULT 0,
                CS INTEGER NOT NULL DEFAULT 0,
                SKY INTEGER NOT NULL DEFAULT 0,
                channelIds TEXT,
                genres TEXT,
                times TEXT,
                isFree INTEGER NOT NULL DEFAULT 0,
                durationMin INTEGER,
                durationMax INTEGER,
                searchPeriods TEXT,
                enable INTEGER NOT NULL DEFAULT 1,
                priority INTEGER NOT NULL DEFAULT 5,
                allowEndLack INTEGER NOT NULL DEFAULT 0,
                avoidDuplicate INTEGER NOT NULL DEFAULT 0,
                periodToAvoidDuplicate INTEGER,
                tags TEXT,
                parentDirectoryName TEXT,
                directory TEXT,
                recordedFormat TEXT,
                mode1 TEXT,
                parentDirectoryName1 TEXT,
                directory1 TEXT,
                mode2 TEXT,
                parentDirectoryName2 TEXT,
                directory2 TEXT,
                mode3 TEXT,
                parentDirectoryName3 TEXT,
                directory3 TEXT,
                isDeleteOriginalAfterEncode INTEGER NOT NULL DEFAULT 0
            );
        `);
        await client.execute(`
            CREATE TABLE IF NOT EXISTS thumbnail (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                filePath TEXT NOT NULL,
                recordedId INTEGER NOT NULL
            );
        `);
        await client.execute(`
            CREATE TABLE IF NOT EXISTS video_file (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                parentDirectoryName TEXT NOT NULL,
                filePath TEXT NOT NULL,
                type TEXT NOT NULL,
                name TEXT NOT NULL,
                size INTEGER NOT NULL DEFAULT 0,
                recordedId INTEGER NOT NULL
            );
        `);
        await client.execute(`
            CREATE TABLE IF NOT EXISTS drop_log_file (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                errorCnt INTEGER NOT NULL,
                dropCnt INTEGER NOT NULL,
                scramblingCnt INTEGER NOT NULL,
                filePath TEXT NOT NULL
            );
        `);
        await client.execute(`
            CREATE TABLE IF NOT EXISTS recorded_tag (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL UNIQUE,
                halfWidthName TEXT NOT NULL,
                color TEXT NOT NULL
            );
        `);
        await client.execute(`
            CREATE TABLE IF NOT EXISTS recorded_tags_recorded_tag (
                recordedId INTEGER NOT NULL,
                recordedTagId INTEGER NOT NULL,
                PRIMARY KEY (recordedId, recordedTagId)
            );
        `);

        // テーブルデータのクリーンアップ
        await client.execute('DELETE FROM recorded_tags_recorded_tag;');
        await client.execute('DELETE FROM recorded_tag;');
        await client.execute('DELETE FROM drop_log_file;');
        await client.execute('DELETE FROM video_file;');
        await client.execute('DELETE FROM thumbnail;');
        await client.execute('DELETE FROM rule;');
        await client.execute('DELETE FROM reserve;');
        await client.execute('DELETE FROM recorded;');
        await client.execute('DELETE FROM channel;');

        const dummyDrizzleOp: IDrizzleOperator = {
            getDB: () => ({
                type: 'sqlite',
                db,
                rawClient: client,
                schema: sqliteSchema,
            }),
        } as any;

        const dummyConfigModel: any = {
            getConfig: () => ({ isAllowAllCORS: true }),
        };

        recordedDB = new RecordedDB(dummyDrizzleOp, dummyRetry);
        reserveDB = new ReserveDB(dummyDrizzleOp, dummyRetry);
        ruleDB = new RuleDB(dummyDrizzleOp, dummyRetry);
        channelDB = new ChannelDB(dummyConfigModel, dummyDrizzleOp, dummyRetry);
        videoFileDB = new VideoFileDB(dummyDrizzleOp, dummyRetry);
    });

    describe('ChannelDB', () => {
        it('inserts and retrieves channels', async () => {
            const service = {
                id: 1001,
                serviceId: 1024,
                networkId: 32736,
                name: 'NHK総合',
                channel: {
                    type: 'GR' as const,
                    channel: '27',
                },
                hasLogoData: true,
            };

            await channelDB.insert([service as any]);

            const channels = await channelDB.findAll();
            expect(channels).toHaveLength(1);
            expect(channels[0].name).toBe('NHK総合');

            const found = await channelDB.findId(1001);
            expect(found).not.toBeNull();
            expect(found?.name).toBe('NHK総合');
        });
    });

    describe('RecordedDB', () => {
        it('performs CRUD, archive date range queries and protect toggle', async () => {
            const columnOption = {
                isNeedVideoFiles: false,
                isNeedThumbnails: false,
                isNeedsDropLog: false,
                isNeedTags: false,
            };

            const r1 = new Recorded();
            r1.channelId = 1001;
            r1.startAt = new Date(2026, 7, 15, 10, 0).getTime();
            r1.endAt = new Date(2026, 7, 15, 11, 0).getTime();
            r1.duration = 3600;
            r1.name = '夏休み特番アニメ';
            r1.halfWidthName = '夏休み特番アニメ';
            r1.genre1 = 7; // アニメ
            r1.isRecording = false;
            r1.isProtected = false;

            const r2 = new Recorded();
            r2.channelId = 1001;
            r2.startAt = new Date(2026, 8, 1, 19, 0).getTime();
            r2.endAt = new Date(2026, 8, 1, 20, 0).getTime();
            r2.duration = 3600;
            r2.name = '秋のドラマSP';
            r2.halfWidthName = '秋のドラマSP';
            r2.genre1 = 3; // ドラマ
            r2.isRecording = false;
            r2.isProtected = false;

            const id1 = await recordedDB.insertOnce(r1);
            const id2 = await recordedDB.insertOnce(r2);

            expect(id1).toBeGreaterThan(0);
            expect(id2).toBeGreaterThan(0);

            // 全件取得
            const [allRecords, allTotal] = await recordedDB.findAll({ isHalfWidth: true }, columnOption);
            expect(allTotal).toBe(2);
            expect(allRecords).toHaveLength(2);

            // キーワード絞り込み検索
            const [kwRecords, kwTotal] = await recordedDB.findAll(
                {
                    isHalfWidth: true,
                    keyword: 'アニメ',
                },
                columnOption,
            );
            expect(kwTotal).toBe(1);
            expect(kwRecords[0].name).toBe('夏休み特番アニメ');

            // ジャンル絞り込み検索 (genre: 7 アニメ)
            const [animeRecords, animeTotal] = await recordedDB.findAll(
                {
                    isHalfWidth: true,
                    genre: 7,
                },
                columnOption,
            );
            expect(animeTotal).toBe(1);
            expect(animeRecords[0].name).toBe('夏休み特番アニメ');

            // 期間指定（年月指定）絞り込み検索 (startAt / endAt)
            // 2026年8月 (7月インデックス) のみ抽出
            const augStart = new Date(2026, 7, 1).getTime();
            const augEnd = new Date(2026, 8, 1).getTime();
            const [augRecords, augTotal] = await recordedDB.findAll(
                {
                    isHalfWidth: true,
                    startAt: augStart,
                    endAt: augEnd,
                },
                columnOption,
            );
            expect(augTotal).toBe(1);
            expect(augRecords[0].name).toBe('夏休み特番アニメ');

            // 2026年9月 (8月インデックス) のみ抽出
            const sepStart = new Date(2026, 8, 1).getTime();
            const sepEnd = new Date(2026, 9, 1).getTime();
            const [sepRecords, sepTotal] = await recordedDB.findAll(
                {
                    isHalfWidth: true,
                    startAt: sepStart,
                    endAt: sepEnd,
                },
                columnOption,
            );
            expect(sepTotal).toBe(1);
            expect(sepRecords[0].name).toBe('秋のドラマSP');

            // 保護フラグのトグル
            await recordedDB.changeProtect(id1, true);
            const protectedItem = await recordedDB.findId(id1);
            expect(protectedItem?.isProtected).toBe(true);

            await recordedDB.changeProtect(id1, false);
            const unprotectedItem = await recordedDB.findId(id1);
            expect(unprotectedItem?.isProtected).toBe(false);

            // 録画終了 (removeRecording) テスト: 実録画時間と実測開始時刻の更新
            const r3 = new Recorded();
            r3.channelId = 1001;
            r3.startAt = 1000000;
            r3.endAt = 2000000;
            r3.duration = 1000000;
            r3.name = '途中録画テスト';
            r3.halfWidthName = '途中録画テスト';
            r3.isRecording = true;
            r3.isProtected = false;

            const id3 = await recordedDB.insertOnce(r3);
            await recordedDB.removeRecording(id3, 500000, 2000000, 1500000);
            const finishedItem = await recordedDB.findId(id3);
            expect(finishedItem?.isRecording).toBe(false);
            expect(finishedItem?.duration).toBe(500000);
            expect(finishedItem?.startAt).toBe(1500000);
            expect(finishedItem?.endAt).toBe(2000000);

            // 削除
            await recordedDB.deleteOnce(id1);
            const [, afterDeleteTotal] = await recordedDB.findAll({ isHalfWidth: true }, columnOption);
            expect(afterDeleteTotal).toBe(2);
        });
    });

    describe('RuleDB & ReserveDB', () => {
        it('manages recording rules and aggregates reserve counts per rule', async () => {
            const ruleOption: any = {
                isTimeSpecification: false,
                searchOption: {
                    keyword: 'ニュース7',
                    GR: true,
                    BS: false,
                    CS: false,
                    SKY: false,
                },
                reserveOption: {
                    enable: true,
                    avoidDuplicate: false,
                    allowEndLack: true,
                },
                saveOption: {},
                encodeOption: {},
            };

            const ruleId = await ruleDB.insertOnce(ruleOption);
            expect(ruleId).toBeGreaterThan(0);

            const [rules, total] = await ruleDB.findAll({});
            expect(total).toBe(1);
            expect(rules).toHaveLength(1);
            expect(rules[0].searchOption.keyword).toBe('ニュース7');

            // ルール紐付き予約を2件追加
            const now = Date.now();
            const res1 = new Reserve();
            res1.updateTime = now;
            res1.ruleId = ruleId;
            res1.channelId = 1001;
            res1.channelType = 'GR';
            res1.channel = '27';
            res1.startAt = now + 10000;
            res1.endAt = now + 40000;
            res1.name = 'ニュース7 #1';
            res1.isSkip = false;
            res1.isConflict = false;

            const res2 = new Reserve();
            res2.updateTime = now;
            res2.ruleId = ruleId;
            res2.channelId = 1001;
            res2.channelType = 'GR';
            res2.channel = '27';
            res2.startAt = now + 50000;
            res2.endAt = now + 80000;
            res2.name = 'ニュース7 #2';
            res2.isSkip = false;
            res2.isConflict = false;

            await reserveDB.insertOnce(res1);
            await reserveDB.insertOnce(res2);

            // ルール別実予約数の集計バッジ表示用カウント取得
            const ruleCounts = await reserveDB.countRuleIds([ruleId], 'all');
            expect(ruleCounts).toHaveLength(1);
            expect(ruleCounts[0].ruleId).toBe(ruleId);
            expect(ruleCounts[0].ruleIdCnt).toBe(2);

            // ルールの有効化/無効化
            await ruleDB.disableOnce(ruleId);
            const disabledRule = await ruleDB.findId(ruleId, true);
            expect(disabledRule?.reserveOption.enable).toBe(false);

            await ruleDB.enableOnce(ruleId);
            const enabledRule = await ruleDB.findId(ruleId, true);
            expect(enabledRule?.reserveOption.enable).toBe(true);

            // searchPeriods, times, recordedFormat を含んだルールの保存と取得
            const advancedRuleOption: any = {
                isTimeSpecification: false,
                searchOption: {
                    keyword: 'アニメ特集',
                    GR: true,
                    times: [
                        {
                            week: 127,
                            start: 20,
                            range: 4,
                        },
                    ],
                    searchPeriods: [
                        {
                            startAt: 1725148800000,
                            endAt: 1727740799000,
                        },
                    ],
                },
                reserveOption: {
                    enable: true,
                    avoidDuplicate: true,
                    allowEndLack: false,
                    periodToAvoidDuplicate: 90,
                },
                saveOption: {
                    recordedFormat: '%YEAR%-%MONTH%-%DAY%_%TITLE%',
                },
                encodeOption: {},
            };

            const advRuleId = await ruleDB.insertOnce(advancedRuleOption);
            expect(advRuleId).toBeGreaterThan(0);

            const advRule = await ruleDB.findId(advRuleId, true);
            expect(advRule).not.toBeNull();
            expect(advRule?.searchOption.keyword).toBe('アニメ特集');
            expect(advRule?.searchOption.times).toEqual([
                {
                    week: 127,
                    start: 20,
                    range: 4,
                },
            ]);
            expect(advRule?.searchOption.searchPeriods).toEqual([
                {
                    startAt: 1725148800000,
                    endAt: 1727740799000,
                },
            ]);
            expect(advRule?.reserveOption.periodToAvoidDuplicate).toBe(90);
            expect(advRule?.saveOption?.recordedFormat).toBe('%YEAR%-%MONTH%-%DAY%_%TITLE%');
        });

        it('should correctly insert and retrieve a rule without keyword', async () => {
            const noKeywordRuleOption: apid.AddRuleOption = {
                isTimeSpecification: false,
                searchOption: {
                    GR: true,
                    BS: false,
                    CS: false,
                    SKY: false,
                    isFree: false,
                    genres: [{ genre: 7 }],
                },
                reserveOption: {
                    enable: true,
                    avoidDuplicate: false,
                    allowEndLack: true,
                },
            };

            const ruleId = await ruleDB.insertOnce(noKeywordRuleOption);
            expect(ruleId).toBeGreaterThan(0);

            const fetched = await ruleDB.findId(ruleId, false);
            expect(fetched).not.toBeNull();
            expect(fetched?.searchOption.keyword).toBeUndefined();
            expect(fetched?.searchOption.genres).toEqual([{ genre: 7 }]);
        });

        it('sorts rules by priority (desc) and id (asc) by default', async () => {
            await client.execute('DELETE FROM rule');

            const createRuleOption = (keyword: string, priority?: number): apid.AddRuleOption => ({
                isTimeSpecification: false,
                searchOption: { keyword, GR: true },
                reserveOption: {
                    enable: true,
                    avoidDuplicate: false,
                    allowEndLack: true,
                    priority,
                },
            });

            // 1. priority 5 (デフォルト)
            const id1 = await ruleDB.insertOnce(createRuleOption('Rule 1', 5));
            // 2. priority 10 (高優先度)
            const id2 = await ruleDB.insertOnce(createRuleOption('Rule 2', 10));
            // 3. priority 1 (低優先度)
            const id3 = await ruleDB.insertOnce(createRuleOption('Rule 3', 1));
            // 4. priority 10 (同優先度・ID大)
            const id4 = await ruleDB.insertOnce(createRuleOption('Rule 4', 10));
            // 5. priority 5 (同優先度・ID大)
            const id5 = await ruleDB.insertOnce(createRuleOption('Rule 5', 5));

            const [rules, total] = await ruleDB.findAll({});
            expect(total).toBe(5);
            expect(rules.map(r => r.id)).toEqual([id2, id4, id1, id5, id3]);

            const keywords = await ruleDB.findKeyword({});
            expect(keywords.map(k => k.id)).toEqual([id2, id4, id1, id5, id3]);
        });
    });

    describe('VideoFileDB', () => {
        it('returns recent encoded files in descending id order excluding ts and orphaned records', async () => {
            const createRecorded = async (name: string): Promise<number> => {
                const rec = new Recorded();
                rec.channelId = 1001;
                rec.isProtected = false;
                rec.startAt = 1700000000000;
                rec.endAt = 1700003600000;
                rec.duration = 3600000;
                rec.name = name;
                rec.halfWidthName = name;
                rec.isRecording = false;
                return await recordedDB.insertOnce(rec);
            };

            const insertVideo = async (
                recordedId: number,
                type: apid.VideoFileType,
                name: string,
                filePath: string,
                size: number,
            ): Promise<number> => {
                const vf = new VideoFile();
                vf.recordedId = recordedId;
                vf.parentDirectoryName = 'recorded';
                vf.filePath = filePath;
                vf.type = type;
                vf.name = name;
                vf.size = size;
                return await videoFileDB.insertOnce(vf);
            };

            const recIds: number[] = [];
            for (let i = 1; i <= 12; i++) {
                recIds.push(await createRecorded(`Program ${i}`));
            }

            // TS ファイルは除外されること
            await insertVideo(recIds[0], 'ts', 'TS', 'prog1.m2ts', 5000000);

            const encodedIds: number[] = [];
            for (let i = 0; i < 12; i++) {
                encodedIds.push(
                    await insertVideo(recIds[i], 'encoded', `H.265_${i + 1}`, `prog${i + 1}.mp4`, (i + 1) * 1000),
                );
            }

            // 存在しない recordedId に紐づく孤立レコードは除外されること
            await insertVideo(999999, 'encoded', 'Orphaned', 'orphan.mp4', 9999);

            const recent = await videoFileDB.findRecentEncoded(10);
            expect(recent).toHaveLength(10);
            expect(recent.map(v => v.id)).toEqual(encodedIds.slice(-10).reverse());
            expect(recent[0].name).toBe('H.265_12');
            expect(recent[0].size).toBe(12000);
            expect(recent[0].recordedId).toBe(recIds[11]);

            expect(await videoFileDB.findRecentEncoded(0)).toEqual([]);
        });

        it('findOldByParentDirectoryName returns oldest removable video file within target directory only', async () => {
            const createRecorded = async (
                name: string,
                startAt: number,
                options: { isProtected?: boolean; isRecording?: boolean } = {},
            ): Promise<number> => {
                const rec = new Recorded();
                rec.channelId = 1001;
                rec.isProtected = options.isProtected ?? false;
                rec.startAt = startAt;
                rec.endAt = startAt + 3600000;
                rec.duration = 3600000;
                rec.name = name;
                rec.halfWidthName = name;
                rec.isRecording = options.isRecording ?? false;
                return await recordedDB.insertOnce(rec);
            };

            const insertVideo = async (
                recordedId: number,
                parentDirectoryName: string,
                type: apid.VideoFileType,
                name: string,
                filePath: string,
            ): Promise<number> => {
                const vf = new VideoFile();
                vf.recordedId = recordedId;
                vf.parentDirectoryName = parentDirectoryName;
                vf.filePath = filePath;
                vf.type = type;
                vf.name = name;
                vf.size = 1000;
                return await videoFileDB.insertOnce(vf);
            };

            // 保護済み・録画中は除外されること
            const protectedRecId = await createRecorded('Protected Old', 1700000000000, { isProtected: true });
            const recordingRecId = await createRecorded('Recording Old', 1700000001000, { isRecording: true });
            await insertVideo(protectedRecId, 'recorded', 'ts', 'TS', 'protected.m2ts');
            await insertVideo(recordingRecId, 'recorded', 'ts', 'TS', 'recording.m2ts');

            // 同一番組が複数保存先にファイルを持つ場合
            const sharedRecId = await createRecorded('Shared Program', 1700000010000);
            const sharedTsId1 = await insertVideo(sharedRecId, 'recorded', 'ts', 'TS-1', 'shared-1.m2ts');
            await insertVideo(sharedRecId, 'recorded', 'ts', 'TS-2', 'shared-2.m2ts');
            const sharedEncodedId = await insertVideo(sharedRecId, 'encoded', 'encoded', 'MP4', 'shared.mp4');

            // encoded 側にさらに古い番組がある場合でも recorded 検索では混入しないこと
            const olderEncodedRecId = await createRecorded('Older Encoded Only', 1700000005000);
            const olderEncodedFileId = await insertVideo(
                olderEncodedRecId,
                'encoded',
                'encoded',
                'MP4',
                'older-encoded.mp4',
            );

            // recorded 側には同一 startAt で複数ファイルのうち最小 videoFiles.id を返すこと
            const oldestRecorded = await videoFileDB.findOldByParentDirectoryName('recorded');
            expect(oldestRecorded).not.toBeNull();
            expect(oldestRecorded?.id).toBe(sharedTsId1);
            expect(oldestRecorded?.parentDirectoryName).toBe('recorded');
            expect(oldestRecorded?.recordedId).toBe(sharedRecId);

            // encoded 側は encoded 内で最古のファイルを返すこと
            const oldestEncoded = await videoFileDB.findOldByParentDirectoryName('encoded');
            expect(oldestEncoded).not.toBeNull();
            expect(oldestEncoded?.id).toBe(olderEncodedFileId);
            expect(oldestEncoded?.parentDirectoryName).toBe('encoded');

            // olderEncodedFile を削除すると sharedRec の encoded ファイルが返ること
            await videoFileDB.deleteOnce(olderEncodedFileId);
            const nextEncoded = await videoFileDB.findOldByParentDirectoryName('encoded');
            expect(nextEncoded?.id).toBe(sharedEncodedId);

            // 対象ファイルが存在しない保存先では null を返すこと
            expect(await videoFileDB.findOldByParentDirectoryName('empty_dir')).toBeNull();
        });
    });
});
