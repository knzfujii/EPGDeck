import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { PassThrough } from 'stream';
import Reserve from '../../src/db/entities/Reserve.js';
import RecordingStreamCreator from '../../src/model/operator/recording/RecordingStreamCreator.js';
import Util from '../../src/util/Util.js';

describe('RecordingStreamCreator Unit Tests', () => {
    let dummyLogger: any;
    let dummyConfig: any;
    let dummyMirakurunClient: any;
    let dummyMirakurunClientModel: any;
    let creator: RecordingStreamCreator;
    let sleepSpy: any;

    beforeEach(() => {
        dummyLogger = {
            getLogger: () => ({
                system: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
            }),
        };

        dummyConfig = {
            getConfig: () => ({
                recording: {
                    priority: {
                        recording: 10,
                        conflict: 5,
                    },
                    timeSpecifiedStartMargin: 1,
                    timeSpecifiedEndMargin: 2,
                },
            }),
        };

        dummyMirakurunClient = {
            priority: 0,
            getProgramStream: vi.fn(),
            getServiceStream: vi.fn(),
            getProgram: vi.fn(),
        };

        dummyMirakurunClientModel = {
            getClient: () => dummyMirakurunClient,
        };

        sleepSpy = vi.spyOn(Util, 'sleep').mockResolvedValue(undefined);

        creator = new RecordingStreamCreator(dummyLogger, dummyConfig, dummyMirakurunClientModel);
    });

    afterEach(() => {
        sleepSpy.mockRestore();
    });

    const createDummyStream = () => {
        const stream = new PassThrough() as any;
        return stream;
    };

    describe('setTuner', () => {
        it('sets tuners once and ignores subsequent setTuner calls', () => {
            const tuners1: any = [{ types: ['GR'] }];
            const tuners2: any = [{ types: ['BS'] }];

            creator.setTuner(tuners1);
            creator.setTuner(tuners2);

            // Access internal tuners array
            const internalTuners = (creator as any).tuners;
            expect(internalTuners).toHaveLength(1);
            expect(internalTuners[0].types).toEqual(['GR']);
        });
    });

    describe('create with program-specified reservation', () => {
        it('assigns available tuner and fetches program stream with normal recording priority', async () => {
            creator.setTuner([
                { types: ['GR'], isAvailable: true, name: 'GR-1' } as any,
                { types: ['BS'], isAvailable: true, name: 'BS-1' } as any,
            ]);

            const mockStream = createDummyStream();
            dummyMirakurunClient.getProgramStream.mockResolvedValue(mockStream);

            const reserve = new Reserve();
            reserve.id = 100;
            reserve.programId = 12345;
            reserve.channelType = 'GR';
            reserve.channel = 'ch27';
            reserve.isConflict = false;

            const stream = await creator.create(reserve);
            expect(stream).toBe(mockStream);
            expect(dummyMirakurunClient.priority).toBe(10);
            expect(dummyMirakurunClient.getProgramStream).toHaveBeenCalledWith({
                id: 12345,
                decode: true,
                signal: undefined,
            });

            // Tuner status check: GR tuner has 1 program
            const tuners = (creator as any).tuners;
            expect(tuners[0].programs).toHaveLength(1);
            expect(tuners[0].programs[0].reserve.id).toBe(100);

            // Emitting end on stream cleans up tuner program
            mockStream.emit('finish');
            mockStream.emit('close');
            mockStream.destroy();
            expect(tuners[0].programs).toHaveLength(0);
        });

        it('reuses tuner when channel is identical (same transponder/service)', async () => {
            creator.setTuner([{ types: ['GR'] } as any]);

            const mockStream1 = createDummyStream();
            const mockStream2 = createDummyStream();
            dummyMirakurunClient.getProgramStream.mockResolvedValueOnce(mockStream1).mockResolvedValueOnce(mockStream2);

            const r1 = new Reserve();
            r1.id = 1;
            r1.programId = 1001;
            r1.channelType = 'GR';
            r1.channel = 'ch27';
            r1.isConflict = false;

            const r2 = new Reserve();
            r2.id = 2;
            r2.programId = 1002;
            r2.channelType = 'GR';
            r2.channel = 'ch27'; // Same channel
            r2.isConflict = false;

            await creator.create(r1);
            await creator.create(r2);

            const tuners = (creator as any).tuners;
            expect(tuners[0].programs).toHaveLength(2);
            expect(tuners[0].programs[0].reserve.id).toBe(1);
            expect(tuners[0].programs[1].reserve.id).toBe(2);
        });

        it('bypasses tuner allocation for conflict reservation and uses conflict priority', async () => {
            creator.setTuner([{ types: ['GR'] } as any]);

            const mockStream = createDummyStream();
            dummyMirakurunClient.getProgramStream.mockResolvedValue(mockStream);

            const reserve = new Reserve();
            reserve.id = 200;
            reserve.programId = 5555;
            reserve.channelType = 'GR';
            reserve.channel = 'ch27';
            reserve.isConflict = true;

            const stream = await creator.create(reserve);
            expect(stream).toBe(mockStream);
            expect(dummyMirakurunClient.priority).toBe(5);

            // Should not be registered in tuner programs
            const tuners = (creator as any).tuners;
            expect(tuners[0].programs).toHaveLength(0);
        });

        it('falls back to direct stream when no tuner can be assigned', async () => {
            // Tuner only supports BS
            creator.setTuner([{ types: ['BS'] } as any]);

            const mockStream = createDummyStream();
            dummyMirakurunClient.getProgramStream.mockResolvedValue(mockStream);

            const reserve = new Reserve();
            reserve.id = 300;
            reserve.programId = 9999;
            reserve.channelType = 'GR'; // Needs GR
            reserve.channel = 'ch27';
            reserve.isConflict = false;

            const stream = await creator.create(reserve);
            expect(stream).toBe(mockStream);

            const tuners = (creator as any).tuners;
            expect(tuners[0].programs).toHaveLength(0);
        });
    });

    describe('time-specified reservation', () => {
        it('throws TimeSpecifiedStreamTimeoutError if endAt is in the past', async () => {
            creator.setTuner([{ types: ['GR'] } as any]);

            const reserve = new Reserve();
            reserve.id = 400;
            reserve.programId = null; // time specified
            reserve.channelType = 'GR';
            reserve.channel = 'ch27';
            reserve.channelId = 10;
            reserve.startAt = Date.now() - 3600000;
            reserve.endAt = Date.now() - 1800000; // past

            await expect(creator.create(reserve)).rejects.toThrow('TimeSpecifiedStreamTimeoutError');
        });

        it('fetches service stream, waits for start time, and schedules auto-destroy timer', async () => {
            creator.setTuner([{ types: ['GR'] } as any]);

            const mockStream = createDummyStream();
            dummyMirakurunClient.getServiceStream.mockResolvedValue(mockStream);

            const now = Date.now();
            const reserve = new Reserve();
            reserve.id = 401;
            reserve.programId = null; // time specified
            reserve.channelType = 'GR';
            reserve.channel = 'ch27';
            reserve.channelId = 10;
            reserve.startAt = now + 5000; // 5s in future
            reserve.endAt = now + 30000; // 30s in future

            const stream = await creator.create(reserve);
            expect(stream).toBe(mockStream);
            expect(dummyMirakurunClient.getServiceStream).toHaveBeenCalledWith({
                id: 10,
                decode: true,
                signal: undefined,
            });

            // Sleep should be called for future startAt
            expect(sleepSpy).toHaveBeenCalled();
            // Verify sleep duration is around (startAt - now - margin * 1000)
            const sleepArg = sleepSpy.mock.calls[0][0];
            expect(sleepArg).toBeGreaterThan(0);
            expect(sleepArg).toBeLessThanOrEqual(5000 - 1000); // 5000ms - 1s margin

            // Timer should be registered
            const timerIndex = (creator as any).timerIndex;
            expect(timerIndex[401]).toBeDefined();

            // Calling changeEndAt updates the timer
            reserve.endAt = now + 60000;
            creator.changeEndAt(reserve);
            expect(timerIndex[401]).toBeDefined();

            // Destroying stream clears timer
            mockStream.emit('end');
            expect(timerIndex[401]).toBeUndefined();
        });

        it('does not sleep when startAt with margin is already past', async () => {
            creator.setTuner([{ types: ['GR'] } as any]);

            const mockStream = createDummyStream();
            dummyMirakurunClient.getServiceStream.mockResolvedValue(mockStream);

            const now = Date.now();
            const reserve = new Reserve();
            reserve.id = 402;
            reserve.programId = null; // time specified
            reserve.channelType = 'GR';
            reserve.channel = 'ch27';
            reserve.channelId = 10;
            reserve.startAt = now; // exactly now (margin of 1s means startAt - 1s is in the past)
            reserve.endAt = now + 30000;

            sleepSpy.mockClear();
            const stream = await creator.create(reserve);
            expect(stream).toBe(mockStream);
            // sleep should not be called since waitTime <= 0
            expect(sleepSpy).not.toHaveBeenCalled();

            mockStream.emit('end');
        });

        it('throws StreamChangeAtError when changeEndAt called on non-time-specified or non-active reserve', () => {
            const reserve = new Reserve();
            reserve.id = 500;
            reserve.programId = 123; // not time-specified
            expect(() => creator.changeEndAt(reserve)).toThrow('StreamChangeAtError');

            reserve.programId = null; // time-specified but not registered
            expect(() => creator.changeEndAt(reserve)).toThrow('StreamChangeAtError');
        });

        it('uses getServiceStream for short program (duration <= threshold)', async () => {
            const mockStream = createDummyStream();
            dummyMirakurunClient.getServiceStream.mockResolvedValue(mockStream);

            const now = Date.now();
            const reserve = new Reserve();
            reserve.id = 601;
            reserve.programId = 99999; // programId is set
            reserve.channelId = 1024;
            reserve.channelType = 'GR';
            reserve.channel = 'ch27';
            reserve.isConflict = false;
            reserve.startAt = now - 1000;
            reserve.endAt = now + 120 * 1000; // 2 minutes (120s <= 300s threshold)

            const stream = await creator.create(reserve);
            expect(stream).toBe(mockStream);
            expect(dummyMirakurunClient.getServiceStream).toHaveBeenCalledWith({
                id: 1024,
                decode: true,
                signal: undefined,
            });
            expect(dummyMirakurunClient.getProgramStream).not.toHaveBeenCalled();

            // cleanup
            mockStream.emit('end');
        });

        it('uses getProgramStream for normal program (duration > threshold)', async () => {
            const mockStream = createDummyStream();
            dummyMirakurunClient.getProgramStream.mockResolvedValue(mockStream);

            const now = Date.now();
            const reserve = new Reserve();
            reserve.id = 602;
            reserve.programId = 88888;
            reserve.channelId = 1024;
            reserve.channelType = 'GR';
            reserve.channel = 'ch27';
            reserve.isConflict = false;
            reserve.startAt = now;
            reserve.endAt = now + 1800 * 1000; // 30 minutes (> 300s threshold)

            const stream = await creator.create(reserve);
            expect(stream).toBe(mockStream);
            expect(dummyMirakurunClient.getProgramStream).toHaveBeenCalledWith({
                id: 88888,
                decode: true,
                signal: undefined,
            });
            expect(dummyMirakurunClient.getServiceStream).not.toHaveBeenCalled();

            // cleanup
            mockStream.emit('end');
        });

        it('clears previous end timer when changeEndAt extends endAt', async () => {
            vi.useFakeTimers();
            try {
                creator.setTuner([{ types: ['GR'] } as any]);
                const mockStream = createDummyStream();
                const destroySpy = vi.spyOn(mockStream, 'destroy');
                dummyMirakurunClient.getServiceStream.mockResolvedValue(mockStream);

                const now = Date.now();
                const reserve = new Reserve();
                reserve.id = 603;
                reserve.programId = null;
                reserve.channelId = 1024;
                reserve.channelType = 'GR';
                reserve.channel = 'ch27';
                reserve.isConflict = false;
                reserve.startAt = now - 5000;
                reserve.endAt = now + 10_000; // ends at +12s (with 2s end margin)

                await creator.create(reserve);

                // Extend endAt by +30s -> should now end at +42s
                reserve.endAt = now + 40_000;
                creator.changeEndAt(reserve);

                // Advance past original end time (+15s): stream must NOT be destroyed yet
                vi.advanceTimersByTime(15_000);
                expect(destroySpy).not.toHaveBeenCalled();

                // Advance past extended end time (+45s total): stream should now be destroyed
                vi.advanceTimersByTime(30_000);
                expect(destroySpy).toHaveBeenCalledTimes(1);
            } finally {
                vi.useRealTimers();
            }
        });
    });
});
