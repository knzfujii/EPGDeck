import { describe, it, expect, vi, beforeEach } from 'vitest';
import api from '../../client/src/lib/apiClient.js';
import {
    isReserveCurrentlyRecording,
    executeRecordingAction,
    resolveSourceVideoFile,
    getReserveStatusColorClass,
    type ReserveLike,
    type RecordingLike,
} from '../../client/src/lib/utils/recording.js';

vi.mock('../../client/src/lib/apiClient.js', () => ({
    default: {
        recording: {
            ':reserveId': {
                finish: { $post: vi.fn() },
                stop: { $post: vi.fn() },
                discard: { $post: vi.fn() },
            },
        },
    },
}));

describe('recording utility', () => {
    const baseReserve: ReserveLike = {
        programId: 1001,
        channelId: 10,
        startAt: 1000000,
        endAt: 2000000,
        isConflict: false,
        isOverlap: false,
        isSkip: false,
    };

    describe('when recordingList is provided', () => {
        it('returns true if programId matches', () => {
            const recordingList: RecordingLike[] = [
                {
                    programId: 1001,
                    channelId: 10,
                    startAt: 1000000,
                    endAt: 2000000,
                },
            ];
            expect(isReserveCurrentlyRecording(baseReserve, recordingList, 500000)).toBe(true);
        });

        it('returns true if channelId matches and startAt/endAt are within 60s tolerance', () => {
            const reserveWithoutProgramId: ReserveLike = {
                channelId: 10,
                startAt: 1000000,
                endAt: 2000000,
            };
            const recordingList: RecordingLike[] = [
                {
                    channelId: 10,
                    startAt: 1000000 + 30000, // +30s
                    endAt: 2000000 - 30000, // -30s
                },
            ];
            expect(isReserveCurrentlyRecording(reserveWithoutProgramId, recordingList, 500000)).toBe(true);
        });

        it('returns false if channelId matches but time difference is 60s or more and outside time window', () => {
            const reserveWithoutProgramId: ReserveLike = {
                channelId: 10,
                startAt: 1000000,
                endAt: 2000000,
            };
            const recordingList: RecordingLike[] = [
                {
                    channelId: 10,
                    startAt: 1000000 + 60000, // 60s difference
                    endAt: 2000000,
                },
            ];
            expect(isReserveCurrentlyRecording(reserveWithoutProgramId, recordingList, 500000)).toBe(false);
        });

        it('returns false for skipped, overlapped, or conflicted reserve even when same programId is recording by another reserve', () => {
            const recordingList: RecordingLike[] = [
                {
                    reserveId: 24314,
                    programId: 1001,
                    channelId: 10,
                    startAt: 1000000,
                    endAt: 2000000,
                },
            ];
            expect(
                isReserveCurrentlyRecording({ ...baseReserve, id: 24334, isSkip: true }, recordingList, 1500000),
            ).toBe(false);
            expect(
                isReserveCurrentlyRecording({ ...baseReserve, id: 24335, isOverlap: true }, recordingList, 1500000),
            ).toBe(false);
            expect(
                isReserveCurrentlyRecording({ ...baseReserve, id: 24336, isConflict: true }, recordingList, 1500000),
            ).toBe(false);
        });

        it('matches strictly by reserveId when both reserve.id and rec.reserveId are present', () => {
            const recordingList: RecordingLike[] = [
                {
                    reserveId: 24314,
                    programId: 1001,
                    channelId: 10,
                    startAt: 1000000,
                    endAt: 2000000,
                },
            ];
            expect(isReserveCurrentlyRecording({ ...baseReserve, id: 24314 }, recordingList, 500000)).toBe(true);
            expect(isReserveCurrentlyRecording({ ...baseReserve, id: 24334 }, recordingList, 500000)).toBe(false);
        });
    });

    describe('fallback to time-based detection', () => {
        const now = 1500000; // between startAt (1000000) and endAt (2000000)

        it('returns true during the broadcast window when not in conflict, overlap, or skip', () => {
            expect(isReserveCurrentlyRecording(baseReserve, [], now)).toBe(true);
            expect(isReserveCurrentlyRecording(baseReserve, null, now)).toBe(true);
        });

        it('returns false when isConflict is true even during broadcast window', () => {
            const conflictReserve: ReserveLike = {
                ...baseReserve,
                isConflict: true,
            };
            expect(isReserveCurrentlyRecording(conflictReserve, [], now)).toBe(false);
        });

        it('returns false when isOverlap is true even during broadcast window', () => {
            const overlapReserve: ReserveLike = {
                ...baseReserve,
                isOverlap: true,
            };
            expect(isReserveCurrentlyRecording(overlapReserve, [], now)).toBe(false);
        });

        it('returns false when isSkip is true even during broadcast window', () => {
            const skipReserve: ReserveLike = {
                ...baseReserve,
                isSkip: true,
            };
            expect(isReserveCurrentlyRecording(skipReserve, [], now)).toBe(false);
        });

        it('returns false before startAt', () => {
            expect(isReserveCurrentlyRecording(baseReserve, [], 999999)).toBe(false);
        });

        it('returns true exactly at startAt', () => {
            expect(isReserveCurrentlyRecording(baseReserve, [], 1000000)).toBe(true);
        });

        it('returns false exactly at endAt', () => {
            expect(isReserveCurrentlyRecording(baseReserve, [], 2000000)).toBe(false);
        });

        it('returns false after endAt', () => {
            expect(isReserveCurrentlyRecording(baseReserve, [], 2000001)).toBe(false);
        });
    });

    describe('executeRecordingAction', () => {
        const target = { id: 123, name: 'テスト番組' };
        const mockNotifier = { open: vi.fn() };

        beforeEach(() => {
            vi.clearAllMocks();
        });

        it('executes finish action and opens success snackbar', async () => {
            (api.recording[':reserveId'].finish.$post as any).mockResolvedValueOnce({ ok: true });

            const result = await executeRecordingAction(target, 'finish', mockNotifier);

            expect(result).toBe(true);
            expect(api.recording[':reserveId'].finish.$post).toHaveBeenCalledWith({
                param: { reserveId: '123' },
            });
            expect(mockNotifier.open).toHaveBeenCalledWith({
                text: '「テスト番組」を完了として保存しました',
                color: 'success',
            });
        });

        it('executes stop action and opens info snackbar', async () => {
            (api.recording[':reserveId'].stop.$post as any).mockResolvedValueOnce({ ok: true });

            const result = await executeRecordingAction(target, 'stop', mockNotifier);

            expect(result).toBe(true);
            expect(api.recording[':reserveId'].stop.$post).toHaveBeenCalledWith({
                param: { reserveId: '123' },
            });
            expect(mockNotifier.open).toHaveBeenCalledWith({
                text: '「テスト番組」を中断して保存しました（未完了扱い）',
                color: 'info',
            });
        });

        it('executes discard action and opens warning snackbar', async () => {
            (api.recording[':reserveId'].discard.$post as any).mockResolvedValueOnce({ ok: true });

            const result = await executeRecordingAction(target, 'discard', mockNotifier);

            expect(result).toBe(true);
            expect(api.recording[':reserveId'].discard.$post).toHaveBeenCalledWith({
                param: { reserveId: '123' },
            });
            expect(mockNotifier.open).toHaveBeenCalledWith({
                text: '「テスト番組」の録画を取り消し、ファイルを破棄しました',
                color: 'warning',
            });
        });

        it('catches API error, opens error snackbar, and returns false', async () => {
            (api.recording[':reserveId'].finish.$post as any).mockRejectedValueOnce(new Error('Network error'));

            const result = await executeRecordingAction(target, 'finish', mockNotifier);

            expect(result).toBe(false);
            expect(mockNotifier.open).toHaveBeenCalledWith({
                text: 'Network error',
                color: 'error',
            });
        });

        it('handles non-Error rejection safely with fallback message', async () => {
            (api.recording[':reserveId'].finish.$post as any).mockRejectedValueOnce('Unexpected string rejection');

            const result = await executeRecordingAction(target, 'finish', mockNotifier);

            expect(result).toBe(false);
            expect(mockNotifier.open).toHaveBeenCalledWith({
                text: '録画操作の実行に失敗しました',
                color: 'error',
            });
        });
    });

    describe('resolveSourceVideoFile', () => {
        const tsFile = { id: 101, type: 'ts', filename: 'test.ts' };
        const mp4File1 = { id: 102, type: 'encoded', filename: 'test_1080p.mp4' };
        const mp4File2 = { id: 103, type: 'encoded', filename: 'test_720p.mp4' };

        it('returns null when videoFiles is null, undefined, or empty', () => {
            expect(resolveSourceVideoFile(null)).toBeNull();
            expect(resolveSourceVideoFile(undefined)).toBeNull();
            expect(resolveSourceVideoFile([])).toBeNull();
        });

        it('returns preferred file when preferredFileId matches', () => {
            const files = [tsFile, mp4File1, mp4File2];
            expect(resolveSourceVideoFile(files, 102)).toEqual(mp4File1);
            expect(resolveSourceVideoFile(files, 103)).toEqual(mp4File2);
            expect(resolveSourceVideoFile(files, 101)).toEqual(tsFile);
        });

        it('defaults to TS file when preferredFileId is not specified or does not match', () => {
            // TS が先頭でない場合でも TS がデフォルトで選ばれること
            const files = [mp4File1, tsFile, mp4File2];
            expect(resolveSourceVideoFile(files)).toEqual(tsFile);
            expect(resolveSourceVideoFile(files, null)).toEqual(tsFile);
            expect(resolveSourceVideoFile(files, 999)).toEqual(tsFile); // 存在しないID指定時もTSにフォールバック
        });

        it('falls back to first file when no TS file exists', () => {
            const files = [mp4File1, mp4File2];
            expect(resolveSourceVideoFile(files)).toEqual(mp4File1);
            expect(resolveSourceVideoFile(files, null)).toEqual(mp4File1);
            expect(resolveSourceVideoFile(files, 999)).toEqual(mp4File1);
        });
    });

    describe('getReserveStatusColorClass', () => {
        it('returns rose classes for recording items', () => {
            expect(getReserveStatusColorClass({ isRecording: true })).toBe(
                'border-rose-300 bg-rose-100 hover:border-rose-400 dark:border-rose-800 dark:bg-rose-950/60',
            );
        });

        it('returns red classes for conflict items', () => {
            expect(getReserveStatusColorClass({ isConflict: true })).toBe(
                'border-red-300 bg-red-100 hover:border-red-400 dark:border-red-800 dark:bg-red-950/60',
            );
        });

        it('returns slate classes for skip or overlap items', () => {
            expect(getReserveStatusColorClass({ isSkip: true })).toBe(
                'border-slate-300 bg-slate-200/80 hover:border-slate-400 dark:border-slate-700 dark:bg-slate-800 text-slate-700 dark:text-slate-300',
            );
            expect(getReserveStatusColorClass({ isOverlap: true })).toBe(
                'border-slate-300 bg-slate-200/80 hover:border-slate-400 dark:border-slate-700 dark:bg-slate-800 text-slate-700 dark:text-slate-300',
            );
        });

        it('returns empty string for normal items without flags', () => {
            expect(getReserveStatusColorClass({})).toBe('');
            expect(
                getReserveStatusColorClass({
                    isRecording: false,
                    isConflict: false,
                    isSkip: false,
                    isOverlap: false,
                }),
            ).toBe('');
        });
    });
});
