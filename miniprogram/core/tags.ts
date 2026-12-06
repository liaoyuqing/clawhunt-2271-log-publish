import { COPY, MAX_TAGS } from './constants';

export interface TagOption {
  label: string;
  value: string;
}

/** mock 标签库：真实项目由 GET /api/mini/tags 下发，此处按工单要求先 mock。 */
export const TAG_OPTIONS: TagOption[] = [
  { label: '航海日常', value: 'sailing-daily' },
  { label: '资源对接', value: 'resource' },
  { label: '行业观察', value: 'insight' },
  { label: '活动回顾', value: 'event' },
  { label: '新人报到', value: 'newcomer' },
  { label: '提问求助', value: 'help' },
];

export interface TagToggleResult {
  tags: string[];
  changed: boolean;
  error: string;
}

/** 多选标签：已选则取消，未选则在未达上限时加入，达到 3 个后拒绝并给出提示。 */
export function toggleTag(selected: string[], value: string): TagToggleResult {
  if (selected.indexOf(value) >= 0) {
    return { tags: selected.filter((item) => item !== value), changed: true, error: '' };
  }
  if (selected.length >= MAX_TAGS) {
    return { tags: selected.slice(), changed: false, error: COPY.tagLimit };
  }
  return { tags: selected.concat(value), changed: true, error: '' };
}
