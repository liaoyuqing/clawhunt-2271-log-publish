import { describe, expect, it } from 'vitest';
import { evaluateGate } from '../miniprogram/core/gate';
import type { GateInput } from '../miniprogram/core/gate';

const base: GateInput = {
  text: '今天跟着船队跑了一趟近海航线，风浪比想象中小。',
  imageCount: 0,
  uploadingCount: 0,
  allUploaded: false,
  tagCount: 0,
  publishing: false,
};

describe('发布门禁（AC2）', () => {
  it('纯文字、无图时可发布', () => {
    expect(evaluateGate(base).enabled).toBe(true);
  });

  it('有图且未全部上传完成时不可发布', () => {
    const state = evaluateGate({ ...base, imageCount: 3, uploadingCount: 2, allUploaded: false });
    expect(state.enabled).toBe(false);
    expect(state.reasons).toContain('images_pending');
    expect(state.reasons).toContain('images_uploading');
  });

  it('有失败图但已无在传的图时，仍按图片未到位拦下，且只报 pending', () => {
    const state = evaluateGate({ ...base, imageCount: 2, uploadingCount: 0, allUploaded: false });
    expect(state.enabled).toBe(false);
    expect(state.reasons).toEqual(['images_pending']);
  });

  it('删掉失败图后（图片张数减一且全部到位）即可发布', () => {
    const failedState = evaluateGate({ ...base, imageCount: 2, uploadingCount: 0, allUploaded: false });
    expect(failedState.enabled).toBe(false);
    const afterRemove = evaluateGate({ ...base, imageCount: 1, uploadingCount: 0, allUploaded: true });
    expect(afterRemove.enabled).toBe(true);
    expect(afterRemove.reasons).toHaveLength(0);
  });

  it('图片全部上传完成、正文合法时恢复可发布', () => {
    const state = evaluateGate({ ...base, imageCount: 9, uploadingCount: 0, allUploaded: true });
    expect(state.enabled).toBe(true);
    expect(state.reasons).toHaveLength(0);
  });

  it('正文为空或超长时不可发布', () => {
    expect(evaluateGate({ ...base, text: '' }).enabled).toBe(false);
    expect(evaluateGate({ ...base, text: 'x'.repeat(1001) }).enabled).toBe(false);
    expect(evaluateGate({ ...base, text: 'x'.repeat(1000) }).enabled).toBe(true);
  });

  it('正在提交时不可重复点击', () => {
    expect(evaluateGate({ ...base, publishing: true }).enabled).toBe(false);
  });

  it('emoji 按字符计：1000 个 emoji 仍在允许范围内', () => {
    const text = '🌊'.repeat(1000);
    expect(evaluateGate({ ...base, text }).enabled).toBe(true);
    expect(evaluateGate({ ...base, text: text + '🌊' }).enabled).toBe(false);
  });
});
