/**
 * 録画状態関連のユーティリティ関数
 */
import api from '../apiClient.js';

export interface ReserveLike {
    id?: number;
    ruleId?: number | null;
    programId?: number | null;
    channelId: number;
    startAt: number;
    endAt: number;
    isConflict?: boolean;
    isOverlap?: boolean;
    isSkip?: boolean;
}

export interface RecordingLike {
    reserveId?: number | null;
    ruleId?: number | null;
    programId?: number | null;
    channelId?: number;
    startAt?: number;
    endAt?: number;
}

/**
 * 予約が現在録画中かどうかを判定する
 *
 * 1. 競合(isConflict)・重複(isOverlap)・スキップ(isSkip)枠は常に false
 * 2. 録画中リスト（/api/recording）に一致するプロセスが存在する場合は true
 *    （双方に予約IDがある場合は reserveId で 1対1 照合）
 * 3. 一致しない場合、時間帯（startAt <= now < endAt）内であれば true
 *
 * @param reserve 判定対象の予約情報
 * @param recordingList 現在録画中の番組リスト
 * @param now 判定基準時刻 (Unixミリ秒, デフォルト: Date.now())
 */
export function isReserveCurrentlyRecording(
    reserve: ReserveLike,
    recordingList?: RecordingLike[] | null,
    now: number = Date.now(),
): boolean {
    // 競合（チューナー不足）、重複無効、手動スキップは録画されない
    if (reserve.isConflict || reserve.isOverlap || reserve.isSkip) {
        return false;
    }

    if (recordingList && recordingList.length > 0) {
        const isMatched = recordingList.some(rec => {
            if (reserve.id != null && rec.reserveId != null) {
                return rec.reserveId === reserve.id;
            }
            return (
                (rec.programId != null && reserve.programId != null && rec.programId === reserve.programId) ||
                (rec.channelId === reserve.channelId &&
                    rec.startAt != null &&
                    rec.endAt != null &&
                    Math.abs(rec.startAt - reserve.startAt) < 60000 &&
                    Math.abs(rec.endAt - reserve.endAt) < 60000)
            );
        });
        if (isMatched) {
            return true;
        }
    }

    // 録画リストに一致しない場合のフォールバック（時間帯判定）
    return reserve.startAt <= now && now < reserve.endAt;
}

export type RecordingActionType = 'finish' | 'stop' | 'discard';

export interface RecordingActionTarget {
    id: number;
    name: string;
    channelId?: number;
    startAt?: number;
    endAt?: number;
    isRecording?: boolean;
}

export type ActionNotificationColor = 'success' | 'info' | 'warning' | 'error';

export interface ActionNotifier {
    open: (options: { text: string; color: ActionNotificationColor }) => void;
}

/**
 * 録画中番組に対する操作（完了として保存・中断して保存・取り消して破棄）を実行する
 *
 * @param target 操作対象の番組（id, name）
 * @param action 操作種別（'finish' | 'stop' | 'discard'）
 * @param notifier 通知先（snackbar等）
 * @returns 処理が成功した場合は true、失敗した場合は false
 */
export async function executeRecordingAction(
    target: RecordingActionTarget,
    action: RecordingActionType,
    notifier?: ActionNotifier,
): Promise<boolean> {
    try {
        if (action === 'finish') {
            await api.recording[':reserveId'].finish.$post({ param: { reserveId: String(target.id) } });
            notifier?.open({ text: `「${target.name}」を完了として保存しました`, color: 'success' });
        } else if (action === 'stop') {
            await api.recording[':reserveId'].stop.$post({ param: { reserveId: String(target.id) } });
            notifier?.open({ text: `「${target.name}」を中断して保存しました（未完了扱い）`, color: 'info' });
        } else if (action === 'discard') {
            await api.recording[':reserveId'].discard.$post({ param: { reserveId: String(target.id) } });
            notifier?.open({ text: `「${target.name}」の録画を取り消し、ファイルを破棄しました`, color: 'warning' });
        }
        return true;
    } catch (e: unknown) {
        console.error(`Failed to execute recording action: ${action}`, e);
        const msg = e instanceof Error ? e.message : '録画操作の実行に失敗しました';
        notifier?.open({ text: msg, color: 'error' });
        return false;
    }
}

/**
 * エンコード元ファイルとして推奨される動画ファイル（デフォルトは TS、なければ先頭）を解決する
 * @param videoFiles 録画番組の動画ファイル一覧
 * @param preferredFileId 明示指定されたファイルID（指定がある場合は優先）
 */
export function resolveSourceVideoFile<T extends { id: number; type: string }>(
    videoFiles: T[] | undefined | null,
    preferredFileId?: number | null,
): T | null {
    if (!videoFiles || videoFiles.length === 0) return null;
    if (preferredFileId != null) {
        const found = videoFiles.find(f => f.id === preferredFileId);
        if (found) return found;
    }
    const tsFile = videoFiles.find(f => f.type === 'ts');
    return tsFile ?? videoFiles[0];
}

/**
 * 予約のステータス（録画中・競合・スキップ・重複）に応じた共通の背景色・枠線色クラスを返す
 * 予約一覧画面およびダッシュボード等で共通のデザインシステムとして利用
 */
export function getReserveStatusColorClass(reserve: {
    isRecording?: boolean;
    isConflict?: boolean;
    isSkip?: boolean;
    isOverlap?: boolean;
}): string {
    if (reserve.isRecording) {
        return 'border-rose-300 bg-rose-100 hover:border-rose-400 dark:border-rose-800 dark:bg-rose-950/60';
    }
    if (reserve.isConflict) {
        return 'border-red-300 bg-red-100 hover:border-red-400 dark:border-red-800 dark:bg-red-950/60';
    }
    if (reserve.isSkip || reserve.isOverlap) {
        return 'border-slate-300 bg-slate-200/80 hover:border-slate-400 dark:border-slate-700 dark:bg-slate-800 text-slate-700 dark:text-slate-300';
    }
    return '';
}
