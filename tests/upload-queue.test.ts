import { describe, expect, it } from 'vitest';
import { UploadQueue } from '../miniprogram/core/upload-queue';
import { COPY } from '../miniprogram/core/constants';
import { bigFile, makeDeps, smallFile } from './helpers/fake-wx';

const A = 'wxfile://tmp/a.jpg';
const B = 'wxfile://tmp/b.jpg';
const C = 'wxfile://tmp/c.jpg';

describe('适配层串起来的整条链路', () => {
  it('选图后逐张上传，全部到位才算就绪', async () => {
    const { deps } = makeDeps({ files: [smallFile(A), smallFile(B)] });
    const queue = new UploadQueue(deps);
    const added = await queue.addFiles([A, B]);
    expect(added.addedIds).toHaveLength(2);
    expect(added.message).toBe('');
    expect(queue.list().map((item) => item.status)).toEqual(['done', 'done']);
  });

  it('压缩后仍超 5MB 的图拒收，不占位只提示', async () => {
    const { deps } = makeDeps({
      files: [bigFile(A), { path: 'wxfile://tmp/huge.jpg', size: 12 * 1024 * 1024 }],
      compressedSizes: { 'wxfile://tmp/huge.jpg': 9 * 1024 * 1024 },
    });
    const queue = new UploadQueue(deps);
    const added = await queue.addFiles([A, 'wxfile://tmp/huge.jpg']);
    expect(added.addedIds).toHaveLength(1);
    expect(added.message).toContain('5MB');
    expect(queue.list().map((item) => item.path)).toEqual([A + '.min']);
  });

  it('连续上传三张只申请一次凭证，重试那一张重新申请', async () => {
    const { deps, tokenCalls } = makeDeps({ files: [smallFile(A), smallFile(B), smallFile(C)], failTimes: { [B]: 1 } });
    const queue = new UploadQueue(deps);
    const added = await queue.addFiles([A, B, C]);
    expect(added.addedIds).toHaveLength(3);
    expect(tokenCalls()).toBe(1);
    expect(queue.list().map((item) => item.status)).toEqual(['done', 'failed', 'done']);
    const failedId = added.addedIds[1];
    expect(await queue.retry(failedId)).toBe(true);
    expect(queue.find(failedId)?.status).toBe('done');
    expect(queue.find(failedId)?.attempts).toBe(2);
    expect(tokenCalls()).toBe(2);
  });

  it('上传失败不是静默的：notice 留下原因，重试成功后清空', async () => {
    const { deps } = makeDeps({ files: [smallFile(A)], failTimes: { [A]: 1 } });
    const queue = new UploadQueue(deps);
    const added = await queue.addFiles([A]);
    expect(queue.notice).toBe(COPY.uploadFailed);
    expect(await queue.retry(added.addedIds[0])).toBe(true);
    expect(queue.notice).toBe('');
  });

  it('同一时刻只有一张图在传，串行链不会交错', async () => {
    const { deps, logs } = makeDeps({ files: [smallFile(A), smallFile(B)], slow: true });
    const queue = new UploadQueue(deps);
    let peak = 0;
    queue.onChange = (items) => {
      const inFlight = items.filter((item) => item.status === 'uploading').length;
      peak = Math.max(peak, inFlight);
    };
    await queue.addFiles([A, B]);
    expect(peak).toBe(1);
    expect(logs).toHaveLength(2);
  });

  it('删除与左右移动只影响顺序，不重传已完成的图', async () => {
    const { deps, logs } = makeDeps({ files: [smallFile(A), smallFile(B)] });
    const queue = new UploadQueue(deps);
    const added = await queue.addFiles([A, B]);
    const before = logs.length;
    queue.moveRight(added.addedIds[0]);
    expect(queue.list().map((item) => item.path)).toEqual([B, A]);
    queue.moveLeft(added.addedIds[0]);
    expect(queue.list().map((item) => item.path)).toEqual([A, B]);
    queue.remove(added.addedIds[0]);
    expect(queue.count).toBe(1);
    expect(logs.length).toBe(before);
  });
});
