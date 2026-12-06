import { describe, expect, it } from 'vitest';
import { UploadQueue } from '../miniprogram/core/upload-queue';
import { MAX_IMAGES, MAX_IMAGE_BYTES } from '../miniprogram/core/constants';
import { bigFile, makeDeps, smallFile } from './helpers/fake-wx';

const PATHS = Array.from({ length: 12 }, (_, i) => 'wxfile://tmp/p' + (i + 1) + '.jpg');

describe('选图上限（AC1）', () => {
  it('已选 9 张后再选第 10 张：队列停在上限并提示', async () => {
    const { deps } = makeDeps({ files: PATHS.map(smallFile) });
    const queue = new UploadQueue(deps);

    const first = await queue.addFiles(PATHS.slice(0, 9));
    expect(first.addedIds).toHaveLength(9);
    expect(first.blockedByLimit).toBe(0);
    expect(queue.count).toBe(MAX_IMAGES);

    // 模拟 wx.chooseMedia 第 10 次回调：只回传一张新图
    const tenth = await queue.addFiles([PATHS[9]]);
    expect(tenth.addedIds).toHaveLength(0);
    expect(tenth.blockedByLimit).toBe(1);
    expect(tenth.message).toBe('最多只能上传 9 张图片');
    expect(queue.count).toBe(MAX_IMAGES);
  });

  it('一次选 12 张只收前 9 张，其余 3 张计入 blockedByLimit', async () => {
    const { deps } = makeDeps({ files: PATHS.map(smallFile) });
    const queue = new UploadQueue(deps);

    const result = await queue.addFiles(PATHS);
    expect(queue.count).toBe(9);
    expect(result.blockedByLimit).toBe(3);
    expect(result.message).toBe('最多只能上传 9 张图片');
  });

  it('超过 5MB 的图先压缩；压缩后仍超限则跳过并提示', async () => {
    const { deps } = makeDeps({
      files: [bigFile('wxfile://tmp/huge.jpg'), smallFile('wxfile://tmp/ok.jpg')],
      compressedSizes: { 'wxfile://tmp/huge.jpg': MAX_IMAGE_BYTES + 1024 },
    });
    const queue = new UploadQueue(deps);

    const result = await queue.addFiles(['wxfile://tmp/huge.jpg', 'wxfile://tmp/ok.jpg']);
    expect(queue.count).toBe(1);
    expect(result.addedIds).toHaveLength(1);
    expect(result.skipped).toHaveLength(1);
    expect(result.skipped[0].reason).toContain('超过 5MB');
    expect(result.message).toContain('超过 5MB');
  });

  it('压缩成功且体积达标时保留压缩后的路径', async () => {
    const { deps } = makeDeps({
      files: [bigFile('wxfile://tmp/big.jpg')],
      compressedSizes: { 'wxfile://tmp/big.jpg': 1024 * 1024 },
    });
    const queue = new UploadQueue(deps);
    const result = await queue.addFiles(['wxfile://tmp/big.jpg']);
    expect(result.addedIds).toHaveLength(1);
    expect(queue.find(result.addedIds[0])?.localPath).toBe('wxfile://tmp/big.jpg.min');
  });
});

describe('上传队列与顺序（AC2/AC5）', () => {
  it('上传中 allUploaded=false，全部完成后才为 true', async () => {
    const { deps } = makeDeps({ files: [smallFile('wxfile://tmp/a.jpg'), smallFile('wxfile://tmp/b.jpg')], slow: true });
    const queue = new UploadQueue(deps);
    const added = await queue.addFiles(['wxfile://tmp/a.jpg', 'wxfile://tmp/b.jpg']);

    expect(queue.snapshot().allUploaded).toBe(false);
    const pending = queue.uploadAll(added.addedIds);
    expect(queue.snapshot().uploadingCount).toBe(2);
    await pending;

    const snapshot = queue.snapshot();
    expect(snapshot.allUploaded).toBe(true);
    expect(snapshot.uploadingCount).toBe(0);
    expect(snapshot.failedCount).toBe(0);
    expect(snapshot.items.map((item) => item.progress)).toEqual([100, 100]);
  });

  it('失败的图保留在队列里，单独 retry 后成功且不影响其他图', async () => {
    const { deps, logs } = makeDeps({
      files: [smallFile('wxfile://tmp/a.jpg'), smallFile('wxfile://tmp/b.jpg')],
      failTimes: { 'wxfile://tmp/b.jpg': 1 },
    });
    const queue = new UploadQueue(deps);
    const added = await queue.addFiles(['wxfile://tmp/a.jpg', 'wxfile://tmp/b.jpg']);
    await queue.uploadAll(added.addedIds);

    const failedId = added.addedIds[1];
    expect(queue.find(added.addedIds[0])?.status).toBe('done');
    expect(queue.find(failedId)?.status).toBe('failed');
    expect(queue.snapshot().allUploaded).toBe(false);
    expect(queue.snapshot().failedCount).toBe(1);

    const ok = await queue.retry(failedId);
    expect(ok).toBe(true);
    expect(queue.find(failedId)?.status).toBe('done');
    expect(queue.find(failedId)?.attempts).toBe(2);
    expect(queue.snapshot().allUploaded).toBe(true);

    const retried = logs.filter((log) => log.filePath === 'wxfile://tmp/b.jpg');
    expect(retried).toHaveLength(2);
    expect(retried[0].ok).toBe(false);
    expect(retried[1].ok).toBe(true);
  });

  it('上传进度按回调逐步推进，完成后固定 100', async () => {
    const { deps } = makeDeps({ files: [smallFile('wxfile://tmp/a.jpg')], slow: true });
    const queue = new UploadQueue(deps);
    const added = await queue.addFiles(['wxfile://tmp/a.jpg']);
    const seen: number[] = [];
    queue.subscribe((snapshot) => {
      if (snapshot.items.length > 0) {
        seen.push(snapshot.items[0].progress);
      }
    });
    await queue.uploadAll(added.addedIds);
    expect(seen).toContain(20);
    expect(seen).toContain(65);
    expect(seen[seen.length - 1]).toBe(100);
  });

  it('左移右移改变顺序，边界返回 false', async () => {
    const paths = ['wxfile://tmp/a.jpg', 'wxfile://tmp/b.jpg', 'wxfile://tmp/c.jpg'];
    const { deps } = makeDeps({ files: paths.map(smallFile) });
    const queue = new UploadQueue(deps);
    const added = await queue.addFiles(paths);

    expect(queue.moveLeft(added.addedIds[0])).toBe(false);
    expect(queue.moveRight(added.addedIds[2])).toBe(false);

    expect(queue.moveRight(added.addedIds[0])).toBe(true);
    expect(queue.snapshot().items.map((item) => item.id)).toEqual([added.addedIds[1], added.addedIds[0], added.addedIds[2]]);

    expect(queue.moveLeft(added.addedIds[0])).toBe(true);
    expect(queue.snapshot().items.map((item) => item.id)).toEqual(added.addedIds);
  });

  it('删除后队列缩短且 allUploaded 重新计算', async () => {
    const { deps } = makeDeps({ files: [smallFile('wxfile://tmp/a.jpg'), smallFile('wxfile://tmp/b.jpg')] });
    const queue = new UploadQueue(deps);
    const added = await queue.addFiles(['wxfile://tmp/a.jpg', 'wxfile://tmp/b.jpg']);
    await queue.uploadAll(added.addedIds);
    expect(queue.snapshot().allUploaded).toBe(true);

    queue.remove(added.addedIds[0]);
    expect(queue.count).toBe(1);
    expect(queue.snapshot().allUploaded).toBe(true);

    queue.remove(added.addedIds[1]);
    expect(queue.count).toBe(0);
    expect(queue.snapshot().allUploaded).toBe(false);
  });

  it('上传凭证在成功链路上只申请一次，重试时重新申请', async () => {
    const { deps, tokenCalls } = makeDeps({
      files: [smallFile('wxfile://tmp/a.jpg'), smallFile('wxfile://tmp/b.jpg')],
      failTimes: { 'wxfile://tmp/b.jpg': 1 },
    });
    const queue = new UploadQueue(deps);
    const added = await queue.addFiles(['wxfile://tmp/a.jpg', 'wxfile://tmp/b.jpg']);
    await queue.uploadAll(added.addedIds);
    expect(tokenCalls()).toBe(1);

    await queue.retry(added.addedIds[1]);
    expect(tokenCalls()).toBe(2);
  });
});
