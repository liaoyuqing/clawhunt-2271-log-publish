import { describe, expect, it } from 'vitest';
import { TokenBroker } from '../miniprogram/core/token-broker';
import type { UploadToken } from '../miniprogram/core/queue-ports';

const TOKEN: UploadToken = { uploadUrl: 'https://upload.mock.local/put', headers: {}, prefix: 'mock/' };

describe('上传凭证（去竞态）', () => {
  it('同一批连续取用只向后端要一次凭证', async () => {
    let calls = 0;
    const broker = new TokenBroker(async () => { calls += 1; return TOKEN; });
    const [a, b] = await Promise.all([broker.acquire(), broker.acquire()]);
    expect(calls).toBe(1);
    expect(a).toBe(b);
  });

  it('invalidate 之后取用会重新申请，且不影响已经拿到的那份', async () => {
    let calls = 0;
    const broker = new TokenBroker(async () => { calls += 1; return { ...TOKEN, prefix: 'mock/' + calls + '/' }; });
    const first = await broker.acquire();
    broker.invalidate();
    const second = await broker.acquire();
    expect(calls).toBe(2);
    expect(first.prefix).toBe('mock/1/');
    expect(second.prefix).toBe('mock/2/');
    expect(first).not.toBe(second);
  });

  it('取凭证失败不缓存失败结果，下一次还会重试', async () => {
    let calls = 0;
    const broker = new TokenBroker(async () => {
      calls += 1;
      if (calls === 1) throw new Error('token 503');
      return TOKEN;
    });
    await expect(broker.acquire()).rejects.toThrow('token 503');
    expect(await broker.acquire()).toBe(TOKEN);
    expect(calls).toBe(2);
  });
});
