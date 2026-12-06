export interface ActivityOption {
  id: string;
  title: string;
  checkinAt: string;
}

/**
 * 关联活动候选：只取"我已报名且已签到"的活动。
 * 工单要求此列表先 mock，因此这里按签到状态过滤一份假数据，接口就绪后换成 GET /api/mini/activities?status=checked_in。
 */
export const MOCK_ACTIVITIES: ActivityOption[] = [
  { id: 'act-1024', title: '十一月会员开放日', checkinAt: '2026-11-14T14:00:00+08:00' },
  { id: 'act-1031', title: '产业链对接沙龙', checkinAt: '2026-11-21T09:30:00+08:00' },
  { id: 'act-1106', title: '航海日志写作工作坊', checkinAt: '2026-11-28T15:00:00+08:00' },
];

export interface MockActivityRow {
  id: string;
  title: string;
  checkedIn: boolean;
  enrolled: boolean;
}

/** 未签到、未报名的活动不得出现在候选里，测试用这份原始表验证过滤逻辑。 */
export const MOCK_ACTIVITY_ROWS: MockActivityRow[] = [
  { id: 'act-1024', title: '十一月会员开放日', checkedIn: true, enrolled: true },
  { id: 'act-1031', title: '产业链对接沙龙', checkedIn: true, enrolled: true },
  { id: 'act-1106', title: '航海日志写作工作坊', checkedIn: true, enrolled: true },
  { id: 'act-1107', title: '十二月会员开放日', checkedIn: false, enrolled: true },
  { id: 'act-1108', title: '供应链专题闭门会', checkedIn: true, enrolled: false },
];

export function pickCheckinActivities(rows: MockActivityRow[]): ActivityOption[] {
  return rows
    .filter((row) => row.enrolled && row.checkedIn)
    .map((row) => {
      const known = MOCK_ACTIVITIES.find((item) => item.id === row.id);
      return { id: row.id, title: row.title, checkinAt: known ? known.checkinAt : '' };
    });
}

export function activityTitle(id: string): string {
  const found = MOCK_ACTIVITIES.find((item) => item.id === id);
  return found ? found.title : '';
}
