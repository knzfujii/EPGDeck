import { ChildProcess } from 'node:child_process';
import * as apid from '../../../api.js';
import IOperatorEncodeEvent, { OperatorFinishEncodeInfo } from '../event/IOperatorEncodeEvent.js';
import IRecordedManageModel, {
    AddVideoFileOption,
    UploadedVideoFileOption,
} from '../operator/recorded/IRecordedManageModel.js';
import IRecordedTagManageModel from '../operator/recordedTag/IRecordedTagManageModel.js';
import IRecordingManageModel from '../operator/recording/IRecordingManageModel.js';
import IReservationManageModel from '../operator/reservation/IReservationManageModel.js';
import IRuleManageModel from '../operator/rule/IRuleManageModel.js';
import IThumbnailManageModel from '../operator/thumbnail/IThumbnailManageModel.js';
import IRecordedDB from '../db/IRecordedDB.js';
import IReserveDB from '../db/IReserveDB.js';
import { LogEntry } from '../ILogger.js';
import ILoggerModel from '../ILoggerModel.js';
import IIPCServer from './IIPCServer.js';
import {
    ChildPushLogMessage,
    IPCArgsMap,
    IPCResponseMap,
    OperatorEncodeEventFunctions,
    ModelName,
    NotifyClientMessage,
    PushEncodeMessage,
    PushLogMessage,
    RecordedFunctions,
    RecordedTagFunctions,
    RecordingFunctions,
    ReplyMessage,
    ReservationFunctions,
    RuleFunctions,
    SendMessage,
    ThumbnailFunctions,
} from './IPCMessageDefine.js';

type ModelFunctions<M extends ModelName> = {
    [F in keyof IPCArgsMap[M] & keyof IPCResponseMap[M] & string]?: (
        msg: SendMessage<M, F>,
    ) => Promise<IPCResponseMap[M][F]>;
};

export default class IPCServer implements IIPCServer {
    private reservationManage: IReservationManageModel;
    private recordedManage: IRecordedManageModel;
    private recordedTagManage: IRecordedTagManageModel;
    private recordingManage: IRecordingManageModel;
    private ruleManage: IRuleManageModel;
    private thumbnailManage: IThumbnailManageModel;
    private encodeEvent: IOperatorEncodeEvent;
    private recordedDB: IRecordedDB;
    private reserveDB: IReserveDB;
    private loggerModel: ILoggerModel;
    private child: ChildProcess | null = null;
    private functions: {
        [M in ModelName]?: Record<string, (msg: SendMessage<any, any>) => Promise<unknown>>;
    } = {};

    constructor(
        reservationManage: IReservationManageModel,
        recordedManage: IRecordedManageModel,
        recordedTagManage: IRecordedTagManageModel,
        recordingManage: IRecordingManageModel,
        ruleManage: IRuleManageModel,
        thumbnailManage: IThumbnailManageModel,
        encodeEvent: IOperatorEncodeEvent,
        recordedDB: IRecordedDB,
        reserveDB: IReserveDB,
        loggerModel: ILoggerModel,
    ) {
        this.reservationManage = reservationManage;
        this.recordedManage = recordedManage;
        this.recordedTagManage = recordedTagManage;
        this.recordingManage = recordingManage;
        this.ruleManage = ruleManage;
        this.thumbnailManage = thumbnailManage;
        this.encodeEvent = encodeEvent;
        this.recordedDB = recordedDB;
        this.reserveDB = reserveDB;
        this.loggerModel = loggerModel;

        this.init();
    }

    public register(child: ChildProcess): void {
        this.child = child;

        this.child.once('exit', () => {
            if (this.child === child) {
                this.child = null;
            }
        });

        this.child.on('message', async (msg: SendMessage | ChildPushLogMessage) => {
            if ('type' in msg && msg.type === 'pushLog') {
                // 子プロセス（Service）からのログを単一ライター（Operator）でファイル出力
                this.loggerModel.writeExternalEntry(msg.entry);
                return;
            }

            const sendMsg = msg as SendMessage;
            const modelFunctions = this.functions[sendMsg.model as ModelName];
            if (typeof modelFunctions !== 'undefined' && typeof modelFunctions[sendMsg.func] !== 'undefined') {
                // 指定された関数が存在するなら実行
                try {
                    const result = await modelFunctions[sendMsg.func](sendMsg);
                    this.reply({
                        id: sendMsg.id,
                        result: result,
                    });
                } catch (err: any) {
                    this.reply({
                        id: sendMsg.id,
                        error: err.message,
                    });
                }
            } else {
                this.reply({
                    id: sendMsg.id,
                    error: 'IPCFunctionError',
                });
            }
        });
    }

    /**
     * 子プロセスに socket.io による状態更新通知を依頼する
     */
    public notifyClient(): void {
        if (this.child === null || !this.child.connected) {
            return;
        }

        try {
            const msg: NotifyClientMessage = {
                type: 'notifyClient',
            };
            this.child.send(msg);
        } catch {
            // ignore
        }
    }

    /**
     * クライアントへエンコードを依頼する
     * @param addOption: apid.AddEncodeProgramOption
     */
    public setEncode(addOption: apid.AddEncodeProgramOption): void {
        if (this.child === null) {
            throw new Error('ChildIsNull');
        }

        if (!this.child.connected) {
            return;
        }

        try {
            const msg: PushEncodeMessage = {
                type: 'pushEncode',
                value: addOption,
            };
            this.child.send(msg);
        } catch {
            // ignore
        }
    }

    /**
     * 子プロセスへログエントリを送信する
     * @param entry: LogEntry
     */
    public pushLog(entry: LogEntry): void {
        if (this.child === null || !this.child.connected) {
            return;
        }

        try {
            const msg: PushLogMessage = {
                type: 'pushLog',
                entry: entry,
            };
            this.child.send(msg);
        } catch {
            // ignore
        }
    }

    /**
     * 応答メッセージ送信
     * @param msg: ReplyMessage
     */
    private reply(msg: ReplyMessage): void {
        if (this.child === null) {
            throw new Error('IPCSendReplyError');
        }

        this.child.send(msg);
    }

    /**
     * 関数登録処理
     */
    private init(): void {
        this.functions[ModelName.reservation] = this.getReservationFunctions();
        this.functions[ModelName.recorded] = this.getRecordedFunctions();
        this.functions[ModelName.recordedTag] = this.getRecordedTagFunctions();
        this.functions[ModelName.recording] = this.getRecordingFunctions();
        this.functions[ModelName.rule] = this.getRuleFunctions();
        this.functions[ModelName.thumbnail] = this.getThumbnailFunctions();
        this.functions[ModelName.encodeEvent] = this.getOperatorEncodeEventFunctions();
    }

    /**
     * set reservation functions
     */
    private getReservationFunctions(): ModelFunctions<ModelName.reservation> {
        const index: ModelFunctions<ModelName.reservation> = {};

        // getBroadcastStatus
        index[ReservationFunctions.getBroadcastStatus] = async () => {
            return this.reservationManage.getBroadcastStatus();
        };

        // add
        index[ReservationFunctions.add] = async msg => {
            const option = this.getArgsValue<apid.ManualReserveOption>(msg, 'option');

            return await this.reservationManage.add(option);
        };

        // update
        index[ReservationFunctions.update] = async msg => {
            const reserveId = this.getArgsValue<apid.ReserveId>(msg, 'reserveId');
            await this.reservationManage.update(reserveId);
        };

        // updateRule
        index[ReservationFunctions.updateRule] = async msg => {
            const ruleId = this.getArgsValue<apid.RuleId>(msg, 'ruleId');
            await this.reservationManage.updateRule(ruleId);
        };

        // updateAll
        index[ReservationFunctions.updateAll] = async msg => {
            const isUntilComplete = this.getArgsValue<boolean>(msg, 'isUntilComplete');

            if (isUntilComplete === true) {
                await this.reservationManage.updateAll();
            } else {
                void this.reservationManage.updateAll();
            }
        };

        // cancel
        index[ReservationFunctions.cancel] = async msg => {
            const reserveId = this.getArgsValue<apid.ReserveId>(msg, 'reserveId');
            await this.reservationManage.cancel(reserveId);
        };

        // removeSkip
        index[ReservationFunctions.removeSkip] = async msg => {
            const reserveId = this.getArgsValue<apid.ReserveId>(msg, 'reserveId');
            await this.reservationManage.removeSkip(reserveId);
        };

        // removeOverlap
        index[ReservationFunctions.removeOverlap] = async msg => {
            const reserveId = this.getArgsValue<apid.ReserveId>(msg, 'reserveId');
            await this.reservationManage.removeOverlap(reserveId);
        };

        // edit
        index[ReservationFunctions.edit] = async msg => {
            const reserveId = this.getArgsValue<apid.ReserveId>(msg, 'reserveId');
            const option = this.getArgsValue<apid.EditManualReserveOption>(msg, 'option');
            await this.reservationManage.edit(reserveId, option);
        };

        return index;
    }

    /**
     * set recorded functions
     */
    private getRecordedFunctions(): ModelFunctions<ModelName.recorded> {
        const index: ModelFunctions<ModelName.recorded> = {};

        // delete
        index[RecordedFunctions.delete] = async msg => {
            const recordedId = this.getArgsValue<apid.RecordedId>(msg, 'recordedId');

            await this.recordedManage.delete(recordedId);
        };

        // updateVideoFileSize
        index[RecordedFunctions.updateVideoFileSize] = async msg => {
            const videoFileId = this.getArgsValue<apid.VideoFileId>(msg, 'videoFileId');

            await this.recordedManage.updateVideoFileSize(videoFileId);
        };

        // addVideoFile
        index[RecordedFunctions.addVideoFile] = async msg => {
            const option = this.getArgsValue<AddVideoFileOption>(msg, 'option');

            return await this.recordedManage.addVideoFile(option);
        };

        // addUploadedVideoFile
        index[RecordedFunctions.addUploadedVideoFile] = async msg => {
            const option = this.getArgsValue<UploadedVideoFileOption>(msg, 'option');

            await this.recordedManage.addUploadedVideoFile(option);
        };

        // createNewRecorded
        index[RecordedFunctions.createNewRecorded] = async msg => {
            const option = this.getArgsValue<apid.CreateNewRecordedOption>(msg, 'option');

            return await this.recordedManage.createNewRecorded(option);
        };

        // deleteVideoFile
        index[RecordedFunctions.deleteVideoFile] = async msg => {
            const videoFileId = this.getArgsValue<apid.VideoFileId>(msg, 'videoFileId');

            await this.recordedManage.deleteVideoFile(videoFileId);
        };

        // changeProtect
        index[RecordedFunctions.changeProtect] = async msg => {
            const recordedId = this.getArgsValue<apid.RecordedId>(msg, 'recordedId');
            const isProtect = this.getArgsValue<boolean>(msg, 'isProtect');

            await this.recordedManage.changeProtect(recordedId, isProtect);
        };

        // videoFileCleanup
        index[RecordedFunctions.videoFileCleanup] = async () => {
            await this.recordedManage.videoFileCleanup();
        };

        // dropLogFileCleanup
        index[RecordedFunctions.dropLogFileCleanup] = async () => {
            await this.recordedManage.dropLogFileCleanup();
        };

        // deleteHistory
        index[RecordedFunctions.deleteHistory] = async msg => {
            const recordedId = this.getArgsValue<apid.RecordedId>(msg, 'recordedId');
            await this.recordedManage.deleteHistory(recordedId);
            void this.reservationManage.updateAll();
        };

        // addHistory
        index[RecordedFunctions.addHistory] = async msg => {
            const recordedId = this.getArgsValue<apid.RecordedId>(msg, 'recordedId');
            await this.recordedManage.addHistory(recordedId);
            void this.reservationManage.updateAll();
        };

        return index;
    }

    /**
     * set recordedTag functions
     */
    private getRecordedTagFunctions(): ModelFunctions<ModelName.recordedTag> {
        const index: ModelFunctions<ModelName.recordedTag> = {};

        index[RecordedTagFunctions.create] = async msg => {
            const name = this.getArgsValue<string>(msg, 'name');
            const color = this.getArgsValue<string>(msg, 'color');

            return await this.recordedTagManage.create(name, color);
        };

        index[RecordedTagFunctions.update] = async msg => {
            const tagId = this.getArgsValue<apid.RecordedTagId>(msg, 'tagId');
            const name = this.getArgsValue<string>(msg, 'name');
            const color = this.getArgsValue<string>(msg, 'color');

            await this.recordedTagManage.update(tagId, name, color);
        };

        index[RecordedTagFunctions.setRelation] = async msg => {
            const tagId = this.getArgsValue<apid.RecordedTagId>(msg, 'tagId');
            const recordedId = this.getArgsValue<apid.RecordedId>(msg, 'recordedId');

            await this.recordedTagManage.setRelation(tagId, recordedId);
        };

        index[RecordedTagFunctions.delete] = async msg => {
            const tagId = this.getArgsValue<apid.RecordedTagId>(msg, 'tagId');

            await this.recordedTagManage.delete(tagId);
        };

        index[RecordedTagFunctions.deleteRelation] = async msg => {
            const tagId = this.getArgsValue<apid.RecordedTagId>(msg, 'tagId');
            const recordedId = this.getArgsValue<apid.RecordedId>(msg, 'recordedId');

            await this.recordedTagManage.deleteRelation(tagId, recordedId);
        };

        return index;
    }

    /**
     * set recording functions
     */
    private getRecordingFunctions(): ModelFunctions<ModelName.recording> {
        const index: ModelFunctions<ModelName.recording> = {};

        // resetTimer
        index[RecordingFunctions.resetTimer] = async () => {
            this.recordingManage.resetTimer();
        };

        // finish (途中完了として保存)
        index[RecordingFunctions.finish] = async msg => {
            const reserveId = this.getArgsValue<apid.ReserveId>(msg, 'reserveId');
            await this.recordingManage.finish(reserveId);
        };

        // stop (中断して保存・未完了扱い)
        index[RecordingFunctions.stop] = async msg => {
            const reserveId = this.getArgsValue<apid.ReserveId>(msg, 'reserveId');
            // 録画ストリームを未完了フラグ (isPlanToDelete = false, isNeedDeleteReservation = false) で停止
            if (this.recordingManage.hasReserve(reserveId)) {
                await this.recordingManage.stop(reserveId);
            }
            // 予約テーブル側も安全にキャンセル（手動なら削除、ルールならスキップ）
            await this.cancelReserveIfExists(reserveId);
        };

        // discard (取り消し・ファイルを破棄)
        index[RecordingFunctions.discard] = async msg => {
            const reserveId = this.getArgsValue<apid.ReserveId>(msg, 'reserveId');
            const recordeds = await this.recordedDB.findReserveId(reserveId);
            const target = recordeds.find(r => r.isRecording);
            if (target) {
                // 録画停止・実ファイル削除・DB削除
                // recordedManage.delete(target.id) により:
                // ① recordingManage.cancel(reserveId, true)（ストリーム強制破棄）
                // ② TS実ファイル・DBレコード削除
                // ③ EventSetter経由で reservationManage.cancel(reserveId) が自動実行される
                await this.recordedManage.delete(target.id);
            } else if (this.recordingManage.hasReserve(reserveId)) {
                await this.recordingManage.cancel(reserveId, true);
            }

            // 録画準備中や上記で予約が残っている場合に備えて、安全に予約をキャンセル（すでに削除済みの場合は何もしない）
            await this.cancelReserveIfExists(reserveId);
        };

        return index;
    }

    /**
     * 指定された予約が存在する場合のみ安全にキャンセル（削除または除外）を実行する
     */
    private async cancelReserveIfExists(reserveId: apid.ReserveId): Promise<void> {
        const reserve = await this.reserveDB.findId(reserveId).catch(() => null);
        if (reserve !== null) {
            await this.reservationManage.cancel(reserveId).catch(() => {});
        }
    }

    /**
     * set rule functions
     */
    private getRuleFunctions(): ModelFunctions<ModelName.rule> {
        const index: ModelFunctions<ModelName.rule> = {};

        // add
        index[RuleFunctions.add] = async msg => {
            const rule = this.getArgsValue<apid.AddRuleOption>(msg, 'rule');

            return await this.ruleManage.add(rule);
        };

        // update
        index[RuleFunctions.update] = async msg => {
            const rule = this.getArgsValue<apid.Rule>(msg, 'rule');

            await this.ruleManage.update(rule);
        };

        // enable
        index[RuleFunctions.enable] = async msg => {
            const ruleId = this.getArgsValue<apid.RuleId>(msg, 'ruleId');

            await this.ruleManage.enable(ruleId);
        };

        // disable
        index[RuleFunctions.disable] = async msg => {
            const ruleId = this.getArgsValue<apid.RuleId>(msg, 'ruleId');

            await this.ruleManage.disable(ruleId);
        };

        // delete
        index[RuleFunctions.delete] = async msg => {
            const ruleId = this.getArgsValue<apid.RuleId>(msg, 'ruleId');

            await this.ruleManage.delete(ruleId);
        };

        // deletes
        index[RuleFunctions.deletes] = async msg => {
            const ruleIds = this.getArgsValue<apid.RuleId[]>(msg, 'ruleIds');

            return await this.ruleManage.deletes(ruleIds);
        };

        return index;
    }

    /**
     * set thumbnail functions
     */
    private getThumbnailFunctions(): ModelFunctions<ModelName.thumbnail> {
        const index: ModelFunctions<ModelName.thumbnail> = {};

        // regenerate
        index[ThumbnailFunctions.regenerate] = async () => {
            await this.thumbnailManage.regenerate();
        };

        // fileCleanup
        index[ThumbnailFunctions.fileCleanup] = async () => {
            await this.thumbnailManage.fileCleanup();
        };

        // add
        index[ThumbnailFunctions.add] = async msg => {
            const videoFileId = this.getArgsValue<apid.VideoFileId>(msg, 'videoFileId');
            const seconds = typeof msg.args?.seconds === 'number' ? msg.args.seconds : undefined;
            const replace = typeof msg.args?.replace === 'boolean' ? msg.args.replace : undefined;

            this.thumbnailManage.add(videoFileId, seconds, replace);
        };

        // delete
        index[ThumbnailFunctions.delete] = async msg => {
            const thumbnailId = this.getArgsValue<apid.ThumbnailId>(msg, 'thumbnailId');

            await this.thumbnailManage.delete(thumbnailId);
        };

        return index;
    }

    /**
     * set operator encode event functions
     */
    private getOperatorEncodeEventFunctions(): ModelFunctions<ModelName.encodeEvent> {
        const index: ModelFunctions<ModelName.encodeEvent> = {};

        // emitFinishEncode
        index[OperatorEncodeEventFunctions.emitFinishEncode] = async msg => {
            const info = this.getArgsValue<OperatorFinishEncodeInfo>(msg, 'info');

            this.encodeEvent.emitFinishEncode(info);
        };

        return index;
    }

    /**
     * SendMessage.args から指定した引数を取り出す
     * @param msg: SendMessage
     * @param argsName: 引数名
     * @return T
     */
    private getArgsValue<T>(msg: SendMessage<any, any>, argsName: string): T {
        const args = msg.args as Record<string, unknown> | undefined;
        if (typeof args === 'undefined' || typeof args[argsName] === 'undefined') {
            throw new Error('IPCArgsError');
        }

        return args[argsName] as T;
    }
}
