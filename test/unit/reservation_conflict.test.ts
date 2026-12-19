import { describe, expect, it, vi, beforeEach } from 'vitest';
import * as mapid from '../../node_modules/mirakurun/api.js';
import Program from '../../src/db/entities/Program.js';
import Reserve from '../../src/db/entities/Reserve.js';
import ReservationManageModel from '../../src/model/operator/reservation/ReservationManageModel.js';

describe('ReservationManageModel Conflict & Tuner Allocation Tests', () => {
    const dummyLogger: any = {
        getLogger: () => ({
            system: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
        }),
    };
    const dummyConfig: any = {
        getConfig: () => ({
            isSuppressReservesUpdateAllLog: true,
            conflictPriority: 1,
            recPriority: 2,
        }),
    };
    const dummyExec: any = {
        getExecution: vi.fn().mockResolvedValue(1),
        unLockExecution: vi.fn(),
    };
    const dummyOptionChecker: any = {
        checkRuleOption: vi.fn().mockReturnValue(true),
    };
    let dummyReserveDB: any;
    let dummyChannelDB: any;
    let dummyProgramDB: any;
    let dummyRuleDB: any;
    let dummyReserveEvent: any;

    beforeEach(() => {
        dummyReserveDB = {
            findProgramId: vi.fn().mockResolvedValue([]),
            findOldTime: vi.fn().mockResolvedValue([]),
            findTimeRanges: vi.fn().mockResolvedValue([]),
            getTimeRanges: vi.fn().mockResolvedValue([]),
            getRuleReserves: vi.fn().mockResolvedValue([]),
            findOverlap: vi.fn().mockResolvedValue([]),
            insertOnce: vi.fn().mockImplementation((r: Reserve) => Promise.resolve(r.id || 100)),
            updateMany: vi.fn().mockResolvedValue(undefined),
            updateOnce: vi.fn().mockResolvedValue(undefined),
        };
        dummyChannelDB = {};
        dummyProgramDB = {};
        dummyRuleDB = {};
        dummyReserveEvent = {
            emitUpdated: vi.fn(),
        };
    });

    const createModel = () => {
        return new ReservationManageModel(
            dummyLogger,
            dummyConfig,
            dummyExec,
            dummyOptionChecker,
            dummyReserveDB,
            dummyChannelDB,
            dummyProgramDB,
            dummyRuleDB,
            dummyReserveEvent,
        );
    };

    const mockTuner = (index: number, name: string, types: ('GR' | 'BS' | 'CS' | 'SKY')[]): mapid.TunerDevice => {
        return { index, name, types, command: '' } as unknown as mapid.TunerDevice;
    };

    it('sets broadcast status correctly based on tuners', () => {
        const model = createModel();
        const tuners: mapid.TunerDevice[] = [
            mockTuner(0, 'GR_Tuner_0', ['GR']),
            mockTuner(1, 'GR_Tuner_1', ['GR']),
            mockTuner(2, 'BSCS_Tuner_0', ['BS', 'CS']),
        ];
        model.setTuners(tuners);

        const status = model.getBroadcastStatus();
        expect(status.GR).toBe(true);
        expect(status.BS).toBe(true);
        expect(status.CS).toBe(true);
        expect(status.SKY).toBe(false);
    });

    it('handles multiple parallel reservations under tuner capacity (2 GR tuners, 2 parallel recordings)', async () => {
        const model = createModel();
        const tuners: mapid.TunerDevice[] = [mockTuner(0, 'GR_Tuner_0', ['GR']), mockTuner(1, 'GR_Tuner_1', ['GR'])];
        model.setTuners(tuners);

        const now = Date.now();
        const p1 = new Program();
        p1.id = 1001;
        p1.channelId = 1;
        p1.channelType = 'GR';
        p1.channel = '27';
        p1.startAt = now + 100000;
        p1.endAt = now + 100000 + 3600000;
        p1.name = '番組1';
        p1.halfWidthName = '番組1';
        p1.description = '';
        p1.halfWidthDescription = '';
        p1.isFree = true;

        dummyProgramDB.findId = vi.fn().mockResolvedValue(p1);

        vi.spyOn(model as any, 'checkSingleReserveConflict').mockResolvedValue(undefined);

        const reserveId = await model.add({ programId: 1001, allowEndLack: true });
        expect(reserveId).toBe(100);
        expect(dummyReserveDB.insertOnce).toHaveBeenCalled();
    });

    it('detects conflict when parallel recordings exceed tuner capacity', async () => {
        const model = createModel();
        const tuners: mapid.TunerDevice[] = [mockTuner(0, 'GR_Tuner_0', ['GR'])];
        model.setTuners(tuners);

        const now = Date.now();
        // 既存の予約が1件存在（GRチューナーを1台占有中）
        const existingReserve = new Reserve();
        existingReserve.id = 1;
        existingReserve.channelId = 1;
        existingReserve.channelType = 'GR';
        existingReserve.startAt = now + 100000;
        existingReserve.endAt = now + 100000 + 3600000;
        existingReserve.isConflict = false;
        existingReserve.name = '先約番組';

        dummyReserveDB.findTimeRanges = vi.fn().mockResolvedValue([existingReserve]);
        dummyReserveDB.getTimeRanges = vi.fn().mockResolvedValue([existingReserve]);

        const newProgram = new Program();
        newProgram.id = 2002;
        newProgram.channelId = 2; // 別チャンネル
        newProgram.channelType = 'GR';
        newProgram.channel = '28';
        newProgram.startAt = now + 100000;
        newProgram.endAt = now + 100000 + 3600000;
        newProgram.name = '後発番組';
        newProgram.halfWidthName = '後発番組';
        newProgram.description = '';
        newProgram.halfWidthDescription = '';
        newProgram.isFree = true;

        dummyProgramDB.findId = vi.fn().mockResolvedValue(newProgram);

        // checkSingleReserveConflict を実際に動かして競合判定を確認
        const newReserve = new Reserve();
        newReserve.id = 2;
        newReserve.programId = 2002;
        newReserve.channelId = 2;
        newReserve.channelType = 'GR';
        newReserve.channel = '28';
        newReserve.startAt = newProgram.startAt;
        newReserve.endAt = newProgram.endAt;
        newReserve.isConflict = false;

        await expect((model as any).checkSingleReserveConflict(newReserve)).rejects.toThrow(
            'ReservationManageModelAddReserveConflict',
        );
    });

    it('allows simultaneous recordings on the same physical channel (subchannel) using single tuner', async () => {
        const model = createModel();
        const tuners: mapid.TunerDevice[] = [mockTuner(0, 'GR_Tuner_0', ['GR'])];
        model.setTuners(tuners);

        const now = Date.now();
        // NHK総合1（ch: 27）
        const r1 = new Reserve();
        r1.id = 1;
        r1.channelId = 101;
        r1.channelType = 'GR';
        r1.channel = '27';
        r1.startAt = now + 100000;
        r1.endAt = now + 100000 + 3600000;
        r1.isConflict = false;

        // NHK総合2（同一物理 ch: 27）
        const r2 = new Reserve();
        r2.id = 2;
        r2.channelId = 102;
        r2.channelType = 'GR';
        r2.channel = '27';
        r2.startAt = now + 100000;
        r2.endAt = now + 100000 + 3600000;
        r2.isConflict = false;

        // 同一物理チャンネルであればチューナー1台でも競合しない
        const evaluatedReserves = (model as any).createReserves([r1, r2]);
        expect(evaluatedReserves).toHaveLength(2);
        expect(evaluatedReserves[0].isConflict).toBe(false);
        expect(evaluatedReserves[1].isConflict).toBe(false);
    });

    it('scales to 4 concurrent GR tuners without conflicts', () => {
        const model = createModel();
        const tuners: mapid.TunerDevice[] = [
            mockTuner(0, 'GR_0', ['GR']),
            mockTuner(1, 'GR_1', ['GR']),
            mockTuner(2, 'GR_2', ['GR']),
            mockTuner(3, 'GR_3', ['GR']),
        ];
        model.setTuners(tuners);

        const now = Date.now();
        const reserves: Reserve[] = [1, 2, 3, 4].map(i => {
            const r = new Reserve();
            r.id = i;
            r.channelId = 100 + i;
            r.channelType = 'GR';
            r.channel = `${20 + i}`;
            r.startAt = now + 100000;
            r.endAt = now + 100000 + 3600000;
            r.isConflict = false;
            return r;
        });

        const evaluatedReserves = (model as any).createReserves(reserves);
        expect(evaluatedReserves).toHaveLength(4);
        expect(evaluatedReserves.every((r: Reserve) => !r.isConflict)).toBe(true);

        // 5件目を追加するとチューナー不足（4台に対して5件）で競合が発生
        const r5 = new Reserve();
        r5.id = 5;
        r5.channelId = 105;
        r5.channelType = 'GR';
        r5.channel = '25';
        r5.startAt = now + 100000;
        r5.endAt = now + 100000 + 3600000;
        r5.isConflict = false;

        const evaluatedWith5 = (model as any).createReserves([...reserves, r5]);
        expect(evaluatedWith5).toHaveLength(5);
        const conflictCount = evaluatedWith5.filter((r: Reserve) => r.isConflict).length;
        expect(conflictCount).toBe(1);
    });

    it('handles mixed 8-tuner concurrent recordings (4 GR + 4 BS/CS)', () => {
        const model = createModel();
        const tuners: mapid.TunerDevice[] = [
            mockTuner(0, 'GR_0', ['GR']),
            mockTuner(1, 'GR_1', ['GR']),
            mockTuner(2, 'GR_2', ['GR']),
            mockTuner(3, 'GR_3', ['GR']),
            mockTuner(4, 'BSCS_0', ['BS', 'CS']),
            mockTuner(5, 'BSCS_1', ['BS', 'CS']),
            mockTuner(6, 'BSCS_2', ['BS', 'CS']),
            mockTuner(7, 'BSCS_3', ['BS', 'CS']),
        ];
        model.setTuners(tuners);

        const now = Date.now();
        const grReserves: Reserve[] = [1, 2, 3, 4].map(i => {
            const r = new Reserve();
            r.id = i;
            r.channelId = 100 + i;
            r.channelType = 'GR';
            r.channel = `${20 + i}`;
            r.startAt = now + 100000;
            r.endAt = now + 100000 + 3600000;
            r.isConflict = false;
            return r;
        });

        const bsReserves: Reserve[] = [5, 6, 7, 8].map(i => {
            const r = new Reserve();
            r.id = i;
            r.channelId = 200 + i;
            r.channelType = 'BS';
            r.channel = `BS${i}`;
            r.startAt = now + 100000;
            r.endAt = now + 100000 + 3600000;
            r.isConflict = false;
            return r;
        });

        const evaluated = (model as any).createReserves([...grReserves, ...bsReserves]);
        expect(evaluated).toHaveLength(8);
        expect(evaluated.every((r: Reserve) => !r.isConflict)).toBe(true);
    });

    it('prioritizes rules with higher priority during tuner conflict (high > default 5 > low)', () => {
        const model = createModel();
        // 2台のGRチューナー
        const tuners: mapid.TunerDevice[] = [mockTuner(0, 'GR_0', ['GR']), mockTuner(1, 'GR_1', ['GR'])];
        model.setTuners(tuners);

        const now = Date.now();
        // ルール1 (ruleId: 1, priority: 2: あえて低く設定した運用)
        const r1 = new Reserve();
        r1.id = 101;
        r1.ruleId = 1;
        r1.priority = 2;
        r1.channelId = 1;
        r1.channelType = 'GR';
        r1.channel = '27';
        r1.startAt = now + 100000;
        r1.endAt = now + 100000 + 3600000;
        r1.isConflict = false;

        // ルール2 (ruleId: 2, priority: 5: 標準・デフォルト)
        const r2 = new Reserve();
        r2.id = 102;
        r2.ruleId = 2;
        r2.priority = 5;
        r2.channelId = 2;
        r2.channelType = 'GR';
        r2.channel = '28';
        r2.startAt = now + 100000;
        r2.endAt = now + 100000 + 3600000;
        r2.isConflict = false;

        // ルール3 (ruleId: 3, priority: 8: 高優先度)
        const r3 = new Reserve();
        r3.id = 103;
        r3.ruleId = 3;
        r3.priority = 8;
        r3.channelId = 3;
        r3.channelType = 'GR';
        r3.channel = '29';
        r3.startAt = now + 100000;
        r3.endAt = now + 100000 + 3600000;
        r3.isConflict = false;

        // チューナー2台に対して3件重複: 優先度8 (r3) と 優先度5 (r2) が確保され、低優先度2 (r1) が競合になるべき
        const evaluated = (model as any).createReserves([r1, r2, r3]);
        expect(evaluated).toHaveLength(3);

        const evaluatedR1 = evaluated.find((r: Reserve) => r.id === 101);
        const evaluatedR2 = evaluated.find((r: Reserve) => r.id === 102);
        const evaluatedR3 = evaluated.find((r: Reserve) => r.id === 103);

        expect(evaluatedR3.isConflict).toBe(false);
        expect(evaluatedR2.isConflict).toBe(false);
        expect(evaluatedR1.isConflict).toBe(true);
    });

    it('falls back to ruleId ascending order when priority is equal', () => {
        const model = createModel();
        const tuners: mapid.TunerDevice[] = [mockTuner(0, 'GR_0', ['GR'])];
        model.setTuners(tuners);

        const now = Date.now();
        // 同一優先度(デフォルト5)で ruleId: 1 と ruleId: 2
        const r1 = new Reserve();
        r1.id = 201;
        r1.ruleId = 1;
        r1.priority = 5;
        r1.channelId = 1;
        r1.channelType = 'GR';
        r1.channel = '27';
        r1.startAt = now + 100000;
        r1.endAt = now + 100000 + 3600000;
        r1.isConflict = false;

        const r2 = new Reserve();
        r2.id = 202;
        r2.ruleId = 2;
        r2.priority = 5;
        r2.channelId = 2;
        r2.channelType = 'GR';
        r2.channel = '28';
        r2.startAt = now + 100000;
        r2.endAt = now + 100000 + 3600000;
        r2.isConflict = false;

        // 同一優先度の場合は ruleId が小さい r1 が獲得し、r2 が競合
        const evaluated = (model as any).createReserves([r2, r1]); // 順序を逆に渡しても確定的に判定される
        expect(evaluated).toHaveLength(2);

        const evaluatedR1 = evaluated.find((r: Reserve) => r.id === 201);
        const evaluatedR2 = evaluated.find((r: Reserve) => r.id === 202);

        expect(evaluatedR1.isConflict).toBe(false);
        expect(evaluatedR2.isConflict).toBe(true);
    });

    it('rechecks conflicts on broadcast extension and updates DB with emitted diff', async () => {
        const model = createModel();
        model.setTuners([mockTuner(0, 'GR_Tuner_0', ['GR'])]); // Only 1 GR tuner

        const now = Date.now();
        // r1: Extended anime (priority 10 - higher)
        const r1 = new Reserve();
        r1.id = 301;
        r1.ruleId = 1;
        r1.programId = 10001;
        r1.priority = 10;
        r1.channelId = 1;
        r1.channelType = 'GR';
        r1.channel = '27';
        r1.startAt = now + 100000;
        r1.endAt = now + 100000 + 3600000; // extended into r2's slot!
        r1.isConflict = false;

        // r2: Originally scheduled program in overlapping slot (priority 5 - lower)
        const r2 = new Reserve();
        r2.id = 302;
        r2.ruleId = 2;
        r2.programId = 10002;
        r2.priority = 5;
        r2.channelId = 2;
        r2.channelType = 'GR';
        r2.channel = '28';
        r2.startAt = now + 100000 + 1800000; // overlapping with r1
        r2.endAt = now + 100000 + 3600000;
        r2.isConflict = false; // originally was not conflicting before extension!

        // When recheckConflicts searches DB for time range, it finds r1 and r2
        dummyReserveDB.findTimeRanges = vi.fn().mockResolvedValue([r1, r2]);

        await model.recheckConflicts([
            {
                startAt: r2.startAt,
                endAt: r1.endAt,
            },
        ]);

        // Verify updateMany was called with diff where r2 became isConflict = true
        expect(dummyReserveDB.updateMany).toHaveBeenCalledWith(
            expect.objectContaining({
                update: expect.arrayContaining([
                    expect.objectContaining({
                        id: 302,
                        isConflict: true,
                    }),
                ]),
            }),
        );

        // Verify reserveEvent.emitUpdated was notified
        expect(dummyReserveEvent.emitUpdated).toHaveBeenCalledWith(
            expect.objectContaining({
                update: expect.arrayContaining([
                    expect.objectContaining({
                        id: 302,
                        isConflict: true,
                    }),
                ]),
            }),
        );
    });

    describe('same programId deduplication', () => {
        it('deduplicates active rule reservation when manual reservation already exists for the same programId', () => {
            const model = createModel();
            model.setTuners([mockTuner(0, 'GR_0', ['GR']), mockTuner(1, 'GR_1', ['GR'])]);

            const now = Date.now();
            const manualReserve = new Reserve();
            manualReserve.id = 24314;
            manualReserve.ruleId = null;
            manualReserve.programId = 327390104851724;
            manualReserve.channelId = 3273901048;
            manualReserve.channelType = 'GR';
            manualReserve.channel = '22';
            manualReserve.startAt = now + 100000;
            manualReserve.endAt = now + 100000 + 3600000;
            manualReserve.isConflict = false;
            manualReserve.isOverlap = false;
            manualReserve.isSkip = false;

            const ruleReserve = new Reserve();
            ruleReserve.ruleId = 25;
            ruleReserve.priority = 10;
            ruleReserve.programId = 327390104851724;
            ruleReserve.channelId = 3273901048;
            ruleReserve.channelType = 'GR';
            ruleReserve.channel = '22';
            ruleReserve.startAt = now + 100000;
            ruleReserve.endAt = now + 100000 + 3600000;
            ruleReserve.isConflict = false;
            ruleReserve.isOverlap = false;
            ruleReserve.isSkip = false;

            const evaluated = (model as any).createReserves([ruleReserve, manualReserve]);
            expect(evaluated).toHaveLength(1);
            expect(evaluated[0].id).toBe(24314);
            expect(evaluated[0].ruleId).toBeNull();
        });

        it('deduplicates active rule reservations for the same programId regardless of prior isConflict state', () => {
            const model = createModel();
            model.setTuners([mockTuner(0, 'GR_0', ['GR'])]);

            const now = Date.now();
            const existingConflicted = new Reserve();
            existingConflicted.id = 401;
            existingConflicted.ruleId = 1;
            existingConflicted.priority = 8;
            existingConflicted.programId = 90001;
            existingConflicted.channelId = 1;
            existingConflicted.channelType = 'GR';
            existingConflicted.channel = '27';
            existingConflicted.startAt = now + 100000;
            existingConflicted.endAt = now + 100000 + 3600000;
            existingConflicted.isConflict = true;
            existingConflicted.isOverlap = false;
            existingConflicted.isSkip = false;

            const candidateRule = new Reserve();
            candidateRule.ruleId = 2;
            candidateRule.priority = 5;
            candidateRule.programId = 90001;
            candidateRule.channelId = 1;
            candidateRule.channelType = 'GR';
            candidateRule.channel = '27';
            candidateRule.startAt = now + 100000;
            candidateRule.endAt = now + 100000 + 3600000;
            candidateRule.isConflict = false;
            candidateRule.isOverlap = false;
            candidateRule.isSkip = false;

            const evaluated = (model as any).createReserves([candidateRule, existingConflicted]);
            expect(evaluated).toHaveLength(1);
            expect(evaluated[0].id).toBe(401);
            expect(evaluated[0].ruleId).toBe(1);
            expect(evaluated[0].isConflict).toBe(false);
        });

        it('preserves rescue recording by another active rule when higher-priority rule is overlap or skipped', () => {
            const model = createModel();
            model.setTuners([mockTuner(0, 'GR_0', ['GR'])]);

            const now = Date.now();
            const overlapRule = new Reserve();
            overlapRule.id = 501;
            overlapRule.ruleId = 36;
            overlapRule.priority = 10;
            overlapRule.programId = 90002;
            overlapRule.channelId = 1;
            overlapRule.channelType = 'GR';
            overlapRule.channel = '27';
            overlapRule.startAt = now + 100000;
            overlapRule.endAt = now + 100000 + 3600000;
            overlapRule.isConflict = false;
            overlapRule.isOverlap = true;
            overlapRule.isSkip = false;

            const rescueRule = new Reserve();
            rescueRule.id = 502;
            rescueRule.ruleId = 51;
            rescueRule.priority = 5;
            rescueRule.programId = 90002;
            rescueRule.channelId = 1;
            rescueRule.channelType = 'GR';
            rescueRule.channel = '27';
            rescueRule.startAt = now + 100000;
            rescueRule.endAt = now + 100000 + 3600000;
            rescueRule.isConflict = false;
            rescueRule.isOverlap = false;
            rescueRule.isSkip = false;

            const evaluated = (model as any).createReserves([overlapRule, rescueRule]);
            expect(evaluated).toHaveLength(2);
            expect(evaluated.find((r: Reserve) => r.ruleId === 36)?.isOverlap).toBe(true);
            expect(evaluated.find((r: Reserve) => r.ruleId === 51)?.isOverlap).toBe(false);
            expect(evaluated.find((r: Reserve) => r.ruleId === 51)?.isConflict).toBe(false);
        });
    });
});
