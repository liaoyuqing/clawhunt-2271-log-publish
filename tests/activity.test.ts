import { describe, expect, it } from 'vitest';
import { MOCK_ACTIVITY_ROWS, MOCK_ACTIVITIES, activityTitle, pickCheckinActivities } from '../miniprogram/core/activity';

describe('关联活动（仅已报名的已签到活动）', () => {
  it('未签到与未报名的活动都被过滤掉', () => {
    const picked = pickCheckinActivities(MOCK_ACTIVITY_ROWS);
    const ids = picked.map((row) => row.id);
    expect(ids).toContain('act-1024');
    expect(ids).not.toContain('act-1107');
    expect(ids).not.toContain('act-1108');
  });

  it('mock 候选与过滤结果一一对应', () => {
    const picked = pickCheckinActivities(MOCK_ACTIVITY_ROWS);
    expect(picked.map((row) => row.id)).toEqual(MOCK_ACTIVITIES.map((row) => row.id));
    expect(picked[0].checkinAt).toBe(MOCK_ACTIVITIES[0].checkinAt);
  });

  it('标题查表在找不到时返回空串', () => {
    expect(activityTitle('act-1024')).toBe(MOCK_ACTIVITIES[0].title);
    expect(activityTitle('act-9999')).toBe('');
  });
});
