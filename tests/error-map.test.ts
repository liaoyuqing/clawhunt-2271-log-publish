import { describe, expect, it } from 'vitest';
import { mapPublishError, readPublishSuccess } from '../miniprogram/core/error-map';

describe('错误映射（AC3）', () => {
  it('422 CONTACT_NOT_ALLOWED 落到文本框下方红字', () => {
    const state = mapPublishError({ statusCode: 422, code: 'CONTACT_NOT_ALLOWED' });
    expect(state.kind).toBe('contact');
    expect(state.placement).toBe('inline');
    expect(state.message).toBe('内容包含联系方式，请修改后重试');
  });

  it('422 但 code 不是 CONTACT_NOT_ALLOWED 时按校验错误处理，不提示联系方式', () => {
    const state = mapPublishError({ statusCode: 422, code: 'TAG_LIMIT_EXCEEDED', message: '标签最多选 3 个' });
    expect(state.kind).toBe('validation');
    expect(state.placement).toBe('inline');
    expect(state.message).toBe('标签最多选 3 个');
    expect(state.message).not.toContain('联系方式');

    const bare = mapPublishError({ statusCode: 422 });
    expect(bare.kind).toBe('validation');
    expect(bare.message).toBe('内容不符合要求');
  });

  it('429 走 toast 且提示今天次数已达上限', () => {
    const state = mapPublishError({ statusCode: 429 });
    expect(state.kind).toBe('rate_limited');
    expect(state.placement).toBe('toast');
    expect(state.message).toBe('今天发布次数已达上限');
    expect(state.retryable).toBe(false);
  });

  it('网络失败与 5xx 都不覆盖红字', () => {
    expect(mapPublishError({ statusCode: 0 }).kind).toBe('network');
    expect(mapPublishError({ statusCode: 503 }).kind).toBe('server');
    expect(mapPublishError({ statusCode: 503 }).placement).toBe('toast');
  });

  it('published 与 pending_review 分流出不同终态', () => {
    const ok = readPublishSuccess({ status: 'published', id: 'post-1' });
    expect(ok.status).toBe('published');
    expect(ok.postId).toBe('post-1');
    expect(ok.pendingNotice).toBe('');

    const pending = readPublishSuccess({ status: 'pending_review', id: 'post-2' });
    expect(pending.status).toBe('pending_review');
    expect(pending.pendingNotice).toBe('已提交，审核通过后展示');
  });
});
