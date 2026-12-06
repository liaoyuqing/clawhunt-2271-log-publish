import { describe, expect, it } from 'vitest';
import { createDraftSnapshot, isDirty, shouldConfirmLeave } from '../miniprogram/core/leave-guard';

const empty = createDraftSnapshot({ text: '', imageCount: 0, tagCount: 0 });

describe('离开确认（AC4）', () => {
  it('空白页直接返回，不弹窗', () => {
    const decision = shouldConfirmLeave({ draft: empty, published: false, submitting: false });
    expect(decision.confirm).toBe(false);
  });

  it('只在正文里有内容也会弹「放弃编辑？」', () => {
    const draft = createDraftSnapshot({ text: '写了半段', imageCount: 0, tagCount: 0 });
    expect(isDirty(draft)).toBe(true);
    const decision = shouldConfirmLeave({ draft, published: false, submitting: false });
    expect(decision.confirm).toBe(true);
    expect(decision.title).toBe('放弃编辑？');
  });

  it('只有图片或只有标签也算未发布内容', () => {
    expect(isDirty(createDraftSnapshot({ text: '  ', imageCount: 1, tagCount: 0 }))).toBe(true);
    expect(isDirty(createDraftSnapshot({ text: '', imageCount: 0, tagCount: 2 }))).toBe(true);
    expect(isDirty(createDraftSnapshot({ text: '', imageCount: 0, tagCount: 0, activityId: 'act-1024' }))).toBe(true);
  });

  it('已发布或正在提交时不弹窗', () => {
    const draft = createDraftSnapshot({ text: '已经发出的内容', imageCount: 2, tagCount: 1 });
    expect(shouldConfirmLeave({ draft, published: true, submitting: false }).confirm).toBe(false);
    expect(shouldConfirmLeave({ draft, published: false, submitting: true }).confirm).toBe(false);
  });
});
