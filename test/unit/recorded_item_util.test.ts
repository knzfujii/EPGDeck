import { describe, expect, it } from 'vitest';
import RecordedItemUtil from '../../src/model/api/RecordedItemUtil.js';
import Recorded from '../../src/db/entities/Recorded.js';

describe('RecordedItemUtil', () => {
    const util = new RecordedItemUtil();

    it('convertRecordedToRecordedItem should include duration from recorded entity', () => {
        const recorded = new Recorded();
        recorded.id = 1;
        recorded.channelId = 101;
        recorded.startAt = 1000000;
        recorded.endAt = 2800000;
        recorded.duration = 1800000; // 30 minutes in ms
        recorded.name = 'テスト番組';
        recorded.halfWidthName = 'ﾃｽﾄ番組';
        recorded.isRecording = false;
        recorded.isProtected = false;

        const item = util.convertRecordedToRecordedItem(recorded, false);
        expect(item.id).toBe(1);
        expect(item.reserveId).toBeUndefined();
        expect(item.startAt).toBe(1000000);
        expect(item.endAt).toBe(2800000);
        expect(item.duration).toBe(1800000);
    });

    it('convertRecordedToRecordedItem should include reserveId when present', () => {
        const recorded = new Recorded();
        recorded.id = 2;
        recorded.reserveId = 24314;
        recorded.channelId = 101;
        recorded.startAt = 1000000;
        recorded.endAt = 2800000;
        recorded.duration = 1800000;
        recorded.name = 'テスト番組2';
        recorded.halfWidthName = 'ﾃｽﾄ番組2';
        recorded.isRecording = true;
        recorded.isProtected = false;

        const item = util.convertRecordedToRecordedItem(recorded, false);
        expect(item.reserveId).toBe(24314);
    });
});
