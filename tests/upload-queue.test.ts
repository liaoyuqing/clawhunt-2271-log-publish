import { describe, expect, it } from 'vitest';
import { UploadQueue } from '../miniprogram/core/upload-queue';
import { tally } from '../miniprogram/core/queue-core';
import { bigFile, makeDeps, smallFile } from './helpers/fake-wx';

const PATHS = ['wxfile://tmp/a.jpg', 'wxfile://tmp/b.jpg'];

describe('适配层串起来的整条链路', () => {
  it('选图后按顺序逐张上传，全部到位才 allow 发布', async () => {
    const { deps } = makeDeps({ files: [smallFile(PATHS[0]), smallFile(PATHS[1])] });
    const queue = new UploadQueue(deps);
    const seen: string[] = [];
    queue.onChange = (items) => seen.push(tally(items).allUploaded ? 'all' : 'partial');
    const added = await queue.addFiles(PATHS);
    expect(added.addedIds).toHaveLength(2);
    expect(added.message).toBe('');
    expect(seen[seen.length - 1]).toBe('all');
    expect(queue.list().map((item) => item.status)).toEqual(['done', 'done']);
  });

  it('超过 5MB 的图先压缩再上传，压完仍超限的只提示不占位', async () => {
    const { deps, logs } = makeDeps({
      files: [bigFile('wxfile://tmp/big.jpg'), { path: 'wxfile://tmp/huge.jpg', size: 12 * 1024 * 1024 }],
      compressedSizes: { 'wxfile://tmp/huge.jpg': 9 * 1024 * 1024 },
    });
    const queue = new UploadQueue(deps);
    const added = await queue.addFiles(['wxfile://tmp/big.jpg', 'wxfile://tmp/huge.jpg']);
    expect(added.addedIds).toHaveLength(1);
    expect(added.message).toContain('5MB');
    expect(logs[0].filePath).toBe('wxfile://tmp/big.jpg.min');
  });

  it('失败单张重试后成功，凭证只申请一次，重试时重新申请', async () => {
    const { deps, tokenCalls } = makeDeps({ files: [smallFile(PATHS[0])], failTimes: { [PATHS[0]]: 1 } });
    const queue = new UploadQueue(deps);
    const added = await queue.addFiles([PATHS[0]]);
    const id = added.addedIds[0];
    expect(queue.find(id)?.status).toBe('failed');
    expect(tokenCalls()).toBe(1);
    expect(await queue.retry(id)).toBe(true);
    expect(queue.find(id)?.status).toBe('done');
    expect(queue.find(id)?.attempts).toBe(2);
    expect(tokenCalls()).toBe(2);
  });

  it('删除与左右移动只影响顺序，不重传已完成的图', async () => {
    const { deps, logs } = makeDeps({ files: [smallFile(PATHS[0]), smallFile(PATHS[1])] });
    const queue = new UploadQueue(deps);
    const added = await queue.addFiles(PATHS);
    const before = logs.length;
    queue.moveRight(added.addedIds[0]);
    expect(queue.list().map((item) => item.path)).toEqual([PATHS[1], PATHS[0]]);
    queue.moveLeft(added.addedIds[0]);
    expect(queue.list().map((item) => item.path)).toEqual([PATHS[0], PATHS[1]]);
    queue.remove(added.addedIds[0]);
    expect(queue.count).toBe(1);
    expect(logs.length).toBe(before);
  });
});
