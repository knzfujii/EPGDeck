import { spawn } from 'node:child_process';
import * as fs from 'node:fs';
import VideoFile from '../../../db/entities/VideoFile.js';
import ProcessUtil from '../../../util/ProcessUtil.js';
import Util from '../../../util/Util.js';
import IVideoFileDB from '../../db/IVideoFileDB.js';
import IConfigFile, { RecordedDirInfo } from '../../IConfigFile.js';
import IConfiguration from '../../IConfiguration.js';
import ILogger from '../../ILogger.js';
import ILoggerModel from '../../ILoggerModel.js';
import IRecordedManageModel from '../recorded/IRecordedManageModel.js';
import IStorageManageModel from './IStorageManageModel.js';

export default class StorageManageModel implements IStorageManageModel {
    private log: ILogger;
    private config: IConfigFile;
    private recordedManage: IRecordedManageModel;
    private videoFileDB: IVideoFileDB;

    private isRunning: boolean = false;
    private timerId: NodeJS.Timeout | null = null;

    constructor(
        logger: ILoggerModel,
        configuration: IConfiguration,
        recordedManage: IRecordedManageModel,
        videoFileDB: IVideoFileDB,
    ) {
        this.log = logger.getLogger();
        this.config = configuration.getConfig();
        this.recordedManage = recordedManage;
        this.videoFileDB = videoFileDB;
    }

    /**
     * 空き容量チェック開始
     */
    public start(): void {
        const checkList: RecordedDirInfo[] = [];
        for (const r of this.config.recording.directories) {
            if (typeof r.limitThreshold !== 'undefined') {
                checkList.push(r);
            }
        }

        // 空き容量チェックが必要なければ何もしない
        if (checkList.length === 0) {
            return;
        }

        if (this.timerId !== null) {
            clearInterval(this.timerId);
            this.timerId = null;
        }

        this.timerId = setInterval(async () => {
            await this.check(checkList).catch(err => {
                this.isRunning = false;
                this.log.system.error('disk check error');
                this.log.system.error(err);
            });
        }, this.config.recording.storageCheckIntervalSeconds * 1000);
    }

    /**
     * 空き容量をチェックし、空きがなければ録画を削除する
     * @param list: RecordedDirInfo[]
     */
    private async check(list: RecordedDirInfo[]): Promise<void> {
        if (this.isRunning === true) {
            return;
        }
        this.isRunning = true;

        try {
            for (const l of list) {
                if (typeof l.limitThreshold === 'undefined') {
                    continue;
                }

                let free: number;
                try {
                    free = await this.getFreeSizeMB(l.path);
                } catch (err: any) {
                    this.log.system.error(`get disk info error: ${l.path}`);
                    this.log.system.error(err);

                    continue;
                }

                // 空き容量が閾値を超えたか
                if (free > l.limitThreshold) {
                    continue;
                }

                if (typeof l.limitCmd !== 'undefined') {
                    // run cmd
                    this.log.system.info(`run storage limit cmd: ${l.limitCmd}`);
                    try {
                        const cmds = ProcessUtil.parseCmdStr(l.limitCmd);
                        // 互換性のためここでは全ての環境変数を渡すため env は未指定
                        const child = spawn(cmds.bin, cmds.args, {
                            stdio: 'ignore',
                        });
                        child.on('error', err => {
                            this.log.system.error(`limit cmd error: ${l.limitCmd}`);
                            this.log.system.error(err);
                        });
                    } catch (err: any) {
                        this.log.system.error(`limit cmd error: ${l.limitCmd}`);
                        this.log.system.error(err);
                    }
                }

                if (l.action === 'remove') {
                    while (free <= l.limitThreshold) {
                        this.log.system.info(`name: ${l.name}, free: ${free}, threshold: ${l.limitThreshold}`);

                        // 削除対象となる保存先内の最古ファイルを取得
                        let videoFile: VideoFile | null;
                        try {
                            videoFile = await this.videoFileDB.findOldByParentDirectoryName(l.name);
                        } catch (err: any) {
                            this.log.system.error(`failed to find old video file in storage: ${l.name}`);
                            this.log.system.error(err);
                            break;
                        }

                        // 削除すべき録画ファイルが見つからなかった
                        if (videoFile === null) {
                            this.log.system.warn(`no removable video file found in storage: ${l.name}`);
                            break;
                        }

                        // 録画ファイルを削除（その番組の最後のファイルなら番組レコードも自動削除）
                        try {
                            this.log.system.info(
                                `storage limit remove video file: ${videoFile.id} (recordedId: ${videoFile.recordedId}, dir: ${l.name})`,
                            );
                            await this.recordedManage.deleteVideoFile(videoFile.id);
                        } catch (err: any) {
                            this.log.system.error(err);
                            break;
                        }

                        // 空き容量取得 (MB)
                        try {
                            free = await this.getFreeSizeMB(l.path);
                        } catch (err: any) {
                            this.log.system.error(`get disk info error: ${l.path}`);
                            this.log.system.error(err);
                            break;
                        }

                        await Util.sleep(100);
                    }
                }
            }
        } finally {
            this.isRunning = false;
        }
    }

    /**
     * 空き容量を取得する (MB 単位)
     * @param dirPath: ディレクトリパス
     * @return Promise<number>
     */
    private async getFreeSizeMB(dirPath: string): Promise<number> {
        const stats = await fs.promises.statfs(dirPath);
        return (stats.bavail * stats.bsize) / 1024 / 1024;
    }

    /**
     * 空き容量チェックを停止
     */
    public stop(): void {
        if (this.timerId !== null) {
            clearInterval(this.timerId);
            this.timerId = null;
        }
    }
}
