import * as path from 'node:path';
import * as apid from '../../../api.js';
import Recorded from '../../db/entities/Recorded.js';
import StrUtil from '../../util/StrUtil.js';
import { EncodeRecordedIdIndex } from '../service/encode/IEncodeManageModel.js';
import IRecordedItemUtil from './IRecordedItemUtil.js';

export default class RecordedItemUtil implements IRecordedItemUtil {
    /**
     * Recorded を RecordedItem に変換する
     * @param recorded: Recorded
     * @param isHalfWidth isHalfWidth
     */
    public convertRecordedToRecordedItem(
        recorded: Recorded,
        isHalfWidth: boolean,
        encodeIndex: EncodeRecordedIdIndex = {},
    ): apid.RecordedItem {
        const item: apid.RecordedItem = {
            id: recorded.id,
            channelId: recorded.channelId,
            startAt: recorded.startAt,
            endAt: recorded.endAt,
            duration: recorded.duration,
            name: StrUtil.getHalfOrFull(recorded.name, recorded.halfWidthName, isHalfWidth),
            isRecording: recorded.isRecording,
            isEncoding: typeof encodeIndex[recorded.id] !== 'undefined',
            isProtected: recorded.isProtected,
        };

        if (recorded.reserveId !== null) {
            item.reserveId = recorded.reserveId;
        }

        if (recorded.ruleId !== null) {
            item.ruleId = recorded.ruleId;
        }

        if (recorded.programId !== null) {
            item.programId = recorded.programId;
        }

        const description = StrUtil.getHalfOrFullNullable(
            recorded.description,
            recorded.halfWidthDescription,
            isHalfWidth,
        );
        if (description !== null) {
            item.description = description;
        }

        const extended = StrUtil.getHalfOrFullNullable(recorded.extended, recorded.halfWidthExtended, isHalfWidth);
        if (extended !== null) {
            item.extended = extended;
        }

        const rawExtStr = isHalfWidth
            ? (recorded.rawHalfWidthExtended ?? recorded.rawExtended)
            : (recorded.rawExtended ?? recorded.rawHalfWidthExtended);
        if (typeof rawExtStr === 'string' && rawExtStr.length > 0) {
            try {
                item.rawExtended = JSON.parse(rawExtStr);
            } catch {
                // ignore parse error
            }
        }

        if (recorded.genre1 !== null) {
            item.genre1 = recorded.genre1;
        }

        if (recorded.subGenre1 !== null) {
            item.subGenre1 = recorded.subGenre1;
        }

        if (recorded.genre2 !== null) {
            item.genre2 = recorded.genre2;
        }

        if (recorded.subGenre2 !== null) {
            item.subGenre2 = recorded.subGenre2;
        }

        if (recorded.genre3 !== null) {
            item.genre3 = recorded.genre3;
        }

        if (recorded.subGenre3 !== null) {
            item.subGenre3 = recorded.subGenre3;
        }

        if (recorded.videoType !== null) {
            item.videoType = <any>recorded.videoType;
        }

        if (recorded.videoResolution !== null) {
            item.videoResolution = <any>recorded.videoResolution;
        }

        if (recorded.videoStreamContent !== null) {
            item.videoStreamContent = recorded.videoStreamContent;
        }

        if (recorded.videoComponentType !== null) {
            item.videoComponentType = recorded.videoComponentType;
        }

        if (recorded.audioSamplingRate !== null) {
            item.audioSamplingRate = <any>recorded.audioSamplingRate;
        }

        if (recorded.audioComponentType !== null) {
            item.audioComponentType = recorded.audioComponentType;
        }

        if (typeof recorded.thumbnails !== 'undefined') {
            item.thumbnails = recorded.thumbnails.map(t => {
                return t.id;
            });
        }

        if (typeof recorded.videoFiles !== 'undefined') {
            item.videoFiles = recorded.videoFiles.map(v => {
                return {
                    id: v.id,
                    name: v.name,
                    filename: path.basename(v.filePath),
                    type: v.type as apid.VideoFileType,
                    size: v.size,
                };
            });
        }

        if (typeof recorded.dropLogFile !== 'undefined' && recorded.dropLogFile !== null) {
            item.dropLogFile = {
                id: recorded.dropLogFile.id,
                errorCnt: recorded.dropLogFile.errorCnt,
                dropCnt: recorded.dropLogFile.dropCnt,
                scramblingCnt: recorded.dropLogFile.scramblingCnt,
            };
        }

        if (typeof recorded.tags !== 'undefined') {
            item.tags = recorded.tags.map(t => {
                return {
                    id: t.id,
                    name: t.name,
                    color: t.color,
                };
            });
        }

        return item;
    }
}
