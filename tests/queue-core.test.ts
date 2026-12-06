import { describe, expect, it } from 'vitest';
import {
  addFiles,
  beginUpload,
  createIdFactory,
  evaluateGate,
  finish,
  moveItem,
  setProgress,
  tally,
} from '../miniprogram/core/queue-core';
import type { Item } from '../miniprogram/core/queue-core';
import { MAX_IMAGE_BYTES } from '../miniprogram/core/constants';

const TEXT = '今天跟着船队走完第三段航线，风浪比预报大一级。';

/** 每次调用都用一个新工厂，id 固定从 img-t1-1 开始，断言可读。 */
function fill(count: number): Item[] {
  const incoming = Array.from({ length: count }, (_, i) => ({ path: 'wxfile://tmp/p' + i + '.jpg', size: 1024 }));
  return addFiles([], incoming, createIdFactory('t1')).items;
}

function allDone(items: Item[]): Item[] {
  return items.map((item) => ({ ...item, status: 'done', progress: 100 }));
}

describe('选图上限（AC1）', () => {
  it('已选 9 张时第 10 张被拒绝并给出上限原因', () => {
    const result = addFiles(fill(9), [{ path: 'wxfile://tmp/ten.jpg', size: 1024 }], createIdFactory('t1'));
    expect(result.items).toHaveLength(9);
    expect(result.rejected).toEqual([{ reason: 'limit', path: 'wxfile://tmp/ten.jpg' }]);
  });

  it('一次给 12 张只收前 9 张，其余 3 张都记 limit', () => {
    const incoming = Array.from({ length: 12 }, (_, i) => ({ path: 'wxfile://tmp/' + i + '.jpg', size: 1024 }));
    const result = addFiles([], incoming, createIdFactory('t1'));
    expect(result.items).toHaveLength(9);
    expect(result.rejected.map((item) => item.reason)).toEqual(['limit', 'limit', 'limit']);
  });

  it('单张超过 5MB 直接拒绝，标为 oversize', () => {
    const result = addFiles([], [{ path: 'wxfile://tmp/huge.jpg', size: MAX_IMAGE_BYTES + 1 }], createIdFactory('t1'));
    expect(result.items).toHaveLength(0);
    expect(result.rejected[0].reason).toBe('oversize');
  });
});

describe('发布门禁（AC2）', () => {
  it('有图未传完时按钮不可点，原因是 images_pending', () => {
    const items = fill(2);
    const gate = evaluateGate({ text: TEXT, items, tagCount: 0, publishing: false });
    expect(gate.enabled).toBe(false);
    expect(gate.reasons).toEqual(['images_pending']);
  });

  it('上传中额外报 images_uploading', () => {
    const items = beginUpload(fill(2), 'img-t1-1');
    const gate = evaluateGate({ text: TEXT, items, tagCount: 0, publishing: false });
    expect(gate.reasons).toEqual(['images_pending', 'images_uploading']);
  });

  it('全部到位后可发布，纯文字零图也可发布', () => {
    expect(evaluateGate({ text: TEXT, items: allDone(fill(3)), tagCount: 1, publishing: false }).enabled).toBe(true);
    expect(evaluateGate({ text: TEXT, items: [], tagCount: 0, publishing: false }).enabled).toBe(true);
  });

  it('正文为空、超 1000 字、正在提交、标签超 3 个都拦下', () => {
    const items: Item[] = [];
    expect(evaluateGate({ text: '', items, tagCount: 0, publishing: false }).reasons).toEqual(['text_invalid']);
    expect(evaluateGate({ text: 'x'.repeat(1001), items, tagCount: 0, publishing: false }).reasons).toEqual(['text_invalid']);
    expect(evaluateGate({ text: TEXT, items, tagCount: 0, publishing: true }).reasons).toEqual(['publishing']);
    expect(evaluateGate({ text: TEXT, items, tagCount: 4, publishing: false }).reasons).toEqual(['tags_overflow']);
  });

  it('删掉唯一失败的那张后门禁放行', () => {
    const items: Item[] = fill(2).map((item) =>
      item.id === 'img-t1-2'
        ? { ...item, status: 'done' as const, progress: 100 }
        : { ...item, status: 'failed' as const }
    );
    expect(evaluateGate({ text: TEXT, items, tagCount: 0, publishing: false }).reasons).toEqual(['images_pending']);
    const left = items.filter((item) => item.id !== 'img-t1-1');
    expect(evaluateGate({ text: TEXT, items: left, tagCount: 0, publishing: false }).enabled).toBe(true);
  });
});

describe('失败重试与进度（AC5）', () => {
  it('失败后再传一次，attempts 只加一，成功后状态为 done', () => {
    const failed = finish(beginUpload(fill(1), 'img-t1-1'), 'img-t1-1', false);
    expect(failed[0].attempts).toBe(1);
    expect(failed[0].status).toBe('failed');
    const retried = finish(beginUpload(failed, 'img-t1-1'), 'img-t1-1', true);
    expect(retried[0].attempts).toBe(2);
    expect(retried[0].status).toBe('done');
    expect(retried[0].progress).toBe(100);
  });

  it('进度按回调推进并夹在 0-100 之间', () => {
    const items = beginUpload(fill(1), 'img-t1-1');
    expect(setProgress(items, 'img-t1-1', 63)[0].progress).toBe(63);
    expect(setProgress(items, 'img-t1-1', 250)[0].progress).toBe(100);
    expect(setProgress(items, 'img-t1-1', -8)[0].progress).toBe(0);
  });

  it('概览里失败数、在传数、是否全部到位各算各的', () => {
    const items = finish(beginUpload(fill(3), 'img-t1-2'), 'img-t1-2', false);
    expect(tally(items)).toEqual({ allUploaded: false, failedCount: 1, uploadingCount: 0 });
    expect(tally([])).toEqual({ allUploaded: false, failedCount: 0, uploadingCount: 0 });
  });
});

describe('顺序与 id', () => {
  it('左移右移改变顺序，越界时原样返回', () => {
    const items = fill(3);
    const moved = moveItem(items, 'img-t1-1', 1);
    expect(moved.map((item) => item.id)).toEqual(['img-t1-2', 'img-t1-1', 'img-t1-3']);
    expect(moveItem(items, 'img-t1-1', -1)).toBe(items);
    expect(moveItem(items, 'img-t1-3', 1)).toBe(items);
  });

  it('同一工厂连续两次给出不同 id，且不含时间戳', () => {
    const factory = createIdFactory('abc123');
    const first = factory();
    const second = factory();
    expect(first).not.toBe(second);
    expect(first).toBe('img-abc123-1');
    expect(first).not.toMatch(/[0-9]{10,}/);
  });
});
