import { spawn } from 'node:child_process';
import * as path from 'node:path';
import * as apid from '../../../../api.js';
import IRecordedDB from '../../db/IRecordedDB.js';
import IVideoFileDB from '../../db/IVideoFileDB.js';
import IConfiguration from '../../IConfiguration.js';
import IIPCClient from '../../ipc/IIPCClient.js';
import FileUtil from '../../../util/FileUtil.js';
import IApiUtil from '../IApiUtil.js';
import IPlayList from '../IPlayList.js';
import IVideoApiModel, { VideoFilePathInfo } from './IVideoApiModel.js';
import IVideoUtil from './IVideoUtil.js';

export default class VideoApiModel implements IVideoApiModel {
    private configuration: IConfiguration;
    private videoFileDB: IVideoFileDB;
    private recordedDB: IRecordedDB;
    private apiUtil: IApiUtil;
    private videoUtil: IVideoUtil;
    private ipc: IIPCClient;

    constructor(
        configuration: IConfiguration,
        videoFileDB: IVideoFileDB,
        recordedDB: IRecordedDB,
        apiUtil: IApiUtil,
        videoUtil: IVideoUtil,
        ipc: IIPCClient,
    ) {
        this.configuration = configuration;
        this.videoFileDB = videoFileDB;
        this.recordedDB = recordedDB;
        this.apiUtil = apiUtil;
        this.videoUtil = videoUtil;
        this.ipc = ipc;
    }

    /**
     * 指定した video fie id のファイルパスを返す
     * @param videoFileId: apid.VideoFileId
     * @return Promise<VideoFilePathInfo | null>
     */
    public async getFullFilePath(videoFileId: apid.VideoFileId): Promise<VideoFilePathInfo | null> {
        const fullPath = await this.videoUtil.getFullFilePathFromId(videoFileId);

        return fullPath === null
            ? null
            : {
                  path: fullPath,
                  mime: this.createMime(fullPath),
              };
    }

    /**
     * 指定されたファイルパスから拡張子に基づき動画ファイルの mime を返す
     * @param filePath: string ファイルパス
     * @return string
     */
    private createMime(filePath: string): string {
        switch (path.extname(filePath).toLowerCase()) {
            case '.m2ts':
            case '.ts':
                return 'video/mp2t';
            case '.mp4':
            case '.m4v':
                return 'video/mp4';
            case '.mkv':
                return 'video/x-matroska';
            case '.webm':
                return 'video/webm';
            case '.mov':
                return 'video/quicktime';
            default:
                throw new Error('MimeTypeError');
        }
    }

    /**
     * 指定した videoFileId の m3u8 形式プレイリスト文字列を取得する
     * @param host: string host
     * @param isSecure: boolean https 通信か
     * @param videoFileId: apid.VideoFileId
     * @return Promise<IPlayList | null>
     */
    public async getM3u8(host: string, isSecure: boolean, videoFileId: apid.VideoFileId): Promise<IPlayList | null> {
        const video = await this.videoFileDB.findId(videoFileId);
        if (video === null || typeof video.recordedId === 'undefined') {
            return null;
        }

        const recorded = await this.recordedDB.findId(video?.recordedId);
        if (recorded === null) {
            return null;
        }

        return {
            name: path.basename(video.filePath) + '.m3u8',
            playList: this.apiUtil.createM3U8PlayListStr({
                host: host,
                isSecure: isSecure,
                name: recorded.name,
                duration: Math.floor(recorded.duration / 1000),
                baseUrl: `/api/videos/${videoFileId}`,
            }),
        };
    }

    /**
     * 指定した video file id のファイルを削除
     * @param videoFileId: apid.VideoFileId
     * @return Promise<void>
     */
    public async deleteVideoFile(videoFileId: apid.VideoFileId): Promise<void> {
        await this.ipc.recorded.deleteVideoFile(videoFileId);
    }

    /**
     * 指定した video file id のファイルの動画長を取得する
     * @param videoFileId: apid.VideoFileId
     * @return Promise<number> 秒
     */
    public async getDuration(videoFileId: apid.VideoFileId): Promise<number> {
        const filePath = await this.videoUtil.getFullFilePathFromId(videoFileId);
        if (filePath === null) {
            throw new Error('VideoFileIsUndefined');
        }

        const videoInfo = await this.videoUtil.getInfo(filePath);

        return videoInfo.duration;
    }

    public async sendToKodi(
        host: string,
        isSecure: boolean,
        kodiName: string,
        videoFileId: apid.VideoFileId,
    ): Promise<void> {
        host = this.apiUtil.getHost(host);

        // kodiName で指定された kodi host を config から探す
        const config = this.configuration.getConfig();
        if (typeof config.kodi === 'undefined') {
            throw new Error('KodiHostsIsUndefined');
        }
        const kodi = config.kodi.find(k => {
            return k.name === kodiName;
        });
        if (typeof kodi === 'undefined') {
            throw new Error('KodiHostIsUndefined');
        }

        const videoFile = await this.videoFileDB.findId(videoFileId);
        if (videoFile === null) {
            throw new Error('VideoFileIsUndefined');
        }

        const source = `${isSecure ? 'https' : 'http'}://${host}/api/videos/${videoFileId}`;

        return this.apiUtil.sendToKodi(source, kodi);
    }

    private static readonly VTT_EXTRACT_TIMEOUT_MS = 30000;

    private vttCache: Map<number, { vtt: string; mtimeMs: number }> = new Map();
    private vttInFlight: Map<number, Promise<string>> = new Map();

    /**
     * 指定した videoFileId の WebVTT 形式字幕テキストを取得する (ファイルレス・インメモリキャッシュ)
     * @param videoFileId: apid.VideoFileId
     * @return Promise<string | null>
     */
    public async getVtt(videoFileId: apid.VideoFileId): Promise<string | null> {
        const fullPath = await this.videoUtil.getFullFilePathFromId(videoFileId);
        if (fullPath === null) {
            return null;
        }

        try {
            const stat = await FileUtil.stat(fullPath);
            const cached = this.vttCache.get(videoFileId);
            if (cached && cached.mtimeMs === stat.mtimeMs) {
                return cached.vtt;
            }

            const inflight = this.vttInFlight.get(videoFileId);
            if (inflight) {
                return await inflight;
            }

            const ffmpegPath = this.configuration.getConfig().encode.binaries.ffmpeg || '/usr/bin/ffmpeg';

            const extractionPromise = (async (): Promise<string> => {
                // FFmpeg で字幕ストリームを WebVTT 形式で抽出 (pipe:1)
                let timedOut = false;
                const vtt = await new Promise<string>(resolve => {
                    const child = spawn(ffmpegPath, ['-i', fullPath, '-map', '0:s:0', '-f', 'webvtt', 'pipe:1'], {
                        windowsHide: true,
                        stdio: ['ignore', 'pipe', 'ignore'],
                    });
                    let settled = false;
                    const stdoutChunks: Buffer[] = [];
                    const timeoutId = setTimeout(() => {
                        timedOut = true;
                        try {
                            child.kill('SIGKILL');
                        } catch {
                            // ignore
                        }
                        finish('WEBVTT\n\n');
                    }, VideoApiModel.VTT_EXTRACT_TIMEOUT_MS);
                    const finish = (result: string) => {
                        if (settled) return;
                        settled = true;
                        clearTimeout(timeoutId);
                        resolve(result);
                    };
                    child.stdout?.on('data', (chunk: Buffer | string) => {
                        stdoutChunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
                    });
                    child.on('close', code => {
                        const stdoutData = Buffer.concat(stdoutChunks).toString('utf-8');
                        if (code === 0 && stdoutData.trim().startsWith('WEBVTT')) {
                            finish(stdoutData);
                        } else {
                            // 字幕なしまたはエラー時は空の有効な WEBVTT を返す
                            finish('WEBVTT\n\n');
                        }
                    });
                    child.on('error', () => {
                        finish('WEBVTT\n\n');
                    });
                });

                // タイムアウト時は空字幕でキャッシュを汚染しない
                if (!timedOut) {
                    // キャッシュ上限管理 (最大100件)
                    if (this.vttCache.size > 100) {
                        const firstKey = this.vttCache.keys().next().value;
                        if (typeof firstKey !== 'undefined') {
                            this.vttCache.delete(firstKey);
                        }
                    }
                    this.vttCache.set(videoFileId, { vtt, mtimeMs: stat.mtimeMs });
                }

                return vtt;
            })();

            this.vttInFlight.set(videoFileId, extractionPromise);
            try {
                return await extractionPromise;
            } finally {
                this.vttInFlight.delete(videoFileId);
            }
        } catch (e) {
            return 'WEBVTT\n\n';
        }
    }
}
