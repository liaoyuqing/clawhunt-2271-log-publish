import { describe, expect, it } from 'vitest';
import { clampText, countChars, validateText } from '../miniprogram/core/text';
import { TAG_OPTIONS, toggleTag } from '../miniprogram/core/tags';
import { MAX_TAGS } from '../miniprogram/core/constants';

describe('正文长度（1-1000 字）', () => {
  it('按 Unicode 码点计数，emoji 与中文都算一个字', () => {
    expect(countChars('航海日志')).toBe(4);
    expect(countChars('🌊🌊')).toBe(2);
    expect(countChars('a🌊b')).toBe(3);
  });

  it('超过 1000 字立即截断并回写', () => {
    const result = clampText('x'.repeat(1005));
    expect(result.length).toBe(1000);
    expect(result.truncated).toBe(true);
    expect(countChars(result.value)).toBe(1000);
  });

  it('未超限时不改动输入', () => {
    const result = clampText('abc');
    expect(result).toEqual({ value: 'abc', length: 3, truncated: false });
  });

  it('空内容校验失败，达到上限仍通过', () => {
    expect(validateText('').ok).toBe(false);
    expect(validateText('   ').ok).toBe(true);
    expect(validateText('x'.repeat(1000)).ok).toBe(true);
    expect(validateText('x'.repeat(1001)).ok).toBe(false);
  });
});

describe('标签多选（最多 3 个）', () => {
  it('第 4 个标签被拒绝并给出提示', () => {
    let tags: string[] = [];
    for (const option of TAG_OPTIONS.slice(0, MAX_TAGS)) {
      const step = toggleTag(tags, option.value);
      expect(step.changed).toBe(true);
      tags = step.tags;
    }
    expect(tags).toHaveLength(3);

    const overflow = toggleTag(tags, TAG_OPTIONS[3].value);
    expect(overflow.changed).toBe(false);
    expect(overflow.error).toBe('最多选择 3 个标签');
    expect(overflow.tags).toHaveLength(3);
  });

  it('再点已选标签取消选择，取消后可以换新的', () => {
    const selected = [TAG_OPTIONS[0].value, TAG_OPTIONS[1].value, TAG_OPTIONS[2].value];
    const off = toggleTag(selected, TAG_OPTIONS[1].value);
    expect(off.changed).toBe(true);
    expect(off.tags).toEqual([TAG_OPTIONS[0].value, TAG_OPTIONS[2].value]);

    const swapped = toggleTag(off.tags, TAG_OPTIONS[3].value);
    expect(swapped.changed).toBe(true);
    expect(swapped.tags).toHaveLength(3);
    expect(swapped.tags).toContain(TAG_OPTIONS[3].value);
  });
});
