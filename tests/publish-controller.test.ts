import { describe, expect, it } from 'vitest';
import { canPublish, onLeaveRequest, onPublishResult, summaryOf, viewOf } from '../miniprogram/core/publish-controller';
import { addFiles, beginUpload, createIdFactory, finish } from '../miniprogram/core/queue-core';
import type { Item } from '../miniprogram/core/queue-core';
import { COPY } from '../miniprogram/core/constants';

const TEXT = '今天跟着船队走完第三段航线，风浪比预报大一级。';

function items(count: number, status: 'done' | 'uploading' | 'failed' = 'done'): Item[] {
  const raw = addFiles([], Array.from({ length: count }, (_, i) => ({ path: 'p' + i, size: 1024 })), createIdFactory('t2')).items;
  return raw.map((item) => ({ ...item, status, progress: status === 'done' ? 100 : 30 }));
}

const base = { text: TEXT, items: items(1), tagCount: 0, publishing: false };

describe('发布门禁与按钮文案（AC2）', () => {
  it('图片没传完时按钮禁用，提示语指向上传', () => {
    const gate = canPublish({ ...base, items: items(2, 'uploading') });
    expect(gate.enabled).toBe(false);
    expect(gate.hint).toBe('图片上传中，全部完成后才可发布');
  });

  it('有失败图但已无在传的图时，提示改成重试或删除', () => {
    const gate = canPublish({ ...base, items: items(1, 'failed') });
    expect(gate.enabled).toBe(false);
    expect(gate.hint).toBe('有图片未上传完成，请重试或删除');
  });

  it('正文超长、标签超限、正在提交各有各的提示', () => {
    expect(canPublish({ ...base, text: '' }).hint).toBe('请填写 1-1000 字的内容');
    expect(canPublish({ ...base, tagCount: 4 }).hint).toBe(COPY.tagLimit);
    expect(canPublish({ ...base, publishing: true }).hint).toBe('正在发布…');
  });

  it('图片全部到位且正文合法时放行', () => {
    expect(canPublish({ ...base, items: items(2) }).enabled).toBe(true);
  });
});

describe('图片区摘要', () => {
  it('失败、在传、全部完成三态各一句文案', () => {
    expect(summaryOf(items(2, 'failed'))).toBe('有 2 张上传失败，点击图片可单独重试');
    expect(summaryOf(items(3, 'uploading'))).toBe('正在上传，完成 0/3');
    expect(summaryOf(items(2, 'done'))).toBe('全部 2 张已上传完成');
    expect(summaryOf([])).toBe('最多 9 张，单张不超过 5MB');
  });

  it('viewOf 把门禁与计数一次算给页面', () => {
    const done = finish(beginUpload(items(1, 'uploading'), 'img-t2-1'), 'img-t2-1', true);
    const view = viewOf({ ...base, items: done });
    expect(view.imageCount).toBe(1);
    expect(view.allUploaded).toBe(true);
    expect(view.canPublish).toBe(true);
    expect(view.failedCount).toBe(0);
  });
});

describe('发布结果分流（AC3）', () => {
  it('published 回信息流，pending_review 留在原地提示', () => {
    expect(onPublishResult({ ok: true, status: 'published' })).toEqual({ to: 'feed', message: '' });
    expect(onPublishResult({ ok: true, status: 'pending_review' })).toEqual({ to: 'pending', message: COPY.pendingReview });
  });

  it('422 CONTACT_NOT_ALLOWED 落成文本框下方红字', () => {
    const decision = onPublishResult({ ok: false, statusCode: 422, code: 'CONTACT_NOT_ALLOWED' });
    expect(decision.to).toBe('inline');
    expect(decision.message).toBe(COPY.contactNotAllowed);
  });

  it('429 落到页头提示条并给出次数上限文案', () => {
    const decision = onPublishResult({ ok: false, statusCode: 429 });
    expect(decision.to).toBe('notice');
    expect(decision.message).toBe(COPY.rateLimited);
  });

  it('422 但码不是 CONTACT_NOT_ALLOWED 时按校验失败处理，不提示联系方式', () => {
    const decision = onPublishResult({ ok: false, statusCode: 422, code: 'TEXT_TOO_LONG', message: 'too long' });
    expect(decision.to).toBe('inline');
    expect(decision.message).toBe('too long');
    expect(decision.message).not.toBe(COPY.contactNotAllowed);
  });
});

describe('离开确认（AC4）', () => {
  it('有未发布内容才弹，标题是放弃编辑', () => {
    const dirty = onLeaveRequest({ text: TEXT, imageCount: 0, tagCount: 0, activityId: '', published: false, submitting: false });
    expect(dirty.confirm).toBe(true);
    expect(dirty.message).toBe('放弃编辑？');
  });

  it('空白页、已发布、正在提交都不弹', () => {
    const clean = { text: '', imageCount: 0, tagCount: 0, activityId: '', published: false, submitting: false };
    expect(onLeaveRequest(clean).confirm).toBe(false);
    expect(onLeaveRequest({ ...clean, text: TEXT, published: true }).confirm).toBe(false);
    expect(onLeaveRequest({ ...clean, text: TEXT, submitting: true }).confirm).toBe(false);
  });
});
