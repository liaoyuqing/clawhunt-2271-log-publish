import { COMPRESS_QUALITY, MAX_IMAGE_BYTES } from '../core/constants';
import { afterCompress, needsCompress } from '../core/queue-core';
import type { QueueDeps, UploadContext } from '../core/queue-ports';
import { fetchUploadToken } from './publish-api';
import { MOCK_MODE, UPLOAD_FILE_FIELD } from './config';
import { readDemoFlags } from './demo';

function compressedPathOf(path: string): string {
  return path + '.compressed.jpg';
}

function statOf(filePath: string): Promise<number> {
  return new Promise<number>((resolve) => {
    wx.getFileSystemManager().stat({
      path: filePath,
      success: (res) => {
        const stats = res.stats as unknown as { size?: number };
        resolve(typeof stats.size === 'number' ? stats.size : 0);
      },
      // stat 失败（临时文件已被回收）按 0 处理，体积校验交给压缩分支，不打断整批选图。
      fail: () => resolve(0),
    });
  });
}

function compressOf(filePath: string, quality: number): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    if (MOCK_MODE) {
      // mock 模式不真的解码图片，按固定质量标记并返回一个稳定的派生路径。
      resolve(compressedPathOf(filePath));
      return;
    }
    wx.compressImage({
      src: filePath,
      quality,
      success: (res) => resolve(res.tempFilePath),
      fail: () => reject(new Error('compress failed')),
    });
  });
}

/**
 * 选图三步：量体积 → 超限才压一次 → 压完重新量。
 * compressImage 不保证达标，因此必须 afterCompress 复测；仍超限的不进 ready，由队列回 oversize。
 */
async function prepareOf(paths: string[]): Promise<{ ready: { path: string; size: number }[]; oversize: boolean }> {
  const ready: { path: string; size: number }[] = [];
  let oversize = false;
  for (const raw of paths) {
    let path = raw;
    let size = await statOf(raw);
    if (needsCompress(size)) {
      try {
        path = await compressOf(raw, COMPRESS_QUALITY);
        size = await statOf(path);
      } catch (err) {
        oversize = true;
        continue;
      }
      if (!afterCompress(size).ok) {
        oversize = true;
        continue;
      }
    }
    ready.push({ path, size });
  }
  return { ready, oversize };
}

/**
 * 把 wx 能力接到队列端口上。
 * 队列本身不碰 wx 全局，测试用普通函数替身替换这一层。
 */
export function createQueueDeps(options?: { failOnce?: boolean; slowMs?: number }): QueueDeps {
  const failedOnce: Record<string, boolean> = {};
  const flags = readDemoFlags();
  const shouldFailOnce = options && typeof options.failOnce === 'boolean' ? options.failOnce : flags.failOnce;
  const slowMs = options && typeof options.slowMs === 'number' ? options.slowMs : flags.slowMs;

  return {
    prepare: prepareOf,
    requestToken: fetchUploadToken,
    upload: (ctx: UploadContext) => uploadOnce(ctx, { failedOnce, shouldFailOnce, slowMs }),
  };
}

interface UploadHooks {
  failedOnce: Record<string, boolean>;
  shouldFailOnce: boolean;
  slowMs: number;
}

function uploadOnce(ctx: UploadContext, hooks: UploadHooks): Promise<{ key: string }> {
  if (MOCK_MODE) {
    return mockUpload(ctx, hooks);
  }
  return new Promise<{ key: string }>((resolve, reject) => {
    const task = wx.uploadFile({
      url: ctx.token.uploadUrl,
      filePath: ctx.filePath,
      name: UPLOAD_FILE_FIELD,
      header: ctx.token.headers,
      formData: { prefix: ctx.token.prefix },
      success: (res) => {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          resolve({ key: ctx.token.prefix + fileNameOf(ctx.filePath) });
          return;
        }
        reject(new Error('upload http ' + res.statusCode));
      },
      fail: (err) => reject(new Error(err.errMsg || 'upload failed')),
    });
    if (typeof task.onProgressUpdate === 'function') {
      task.onProgressUpdate((res) => ctx.onProgress(res.progress));
    }
  });
}

/** mock 直传：按 4 段推进进度，可选地让某个文件的首轮失败一次。 */
function mockUpload(ctx: UploadContext, hooks: UploadHooks): Promise<{ key: string }> {
  const failThisTime = hooks.shouldFailOnce && hooks.failedOnce[ctx.filePath] !== true;
  const steps = [18, 42, 71, 100];
  const gap = 90 + hooks.slowMs;
  return new Promise<{ key: string }>((resolve, reject) => {
    let index = 0;
    const tick = () => {
      if (index >= steps.length) {
        if (failThisTime) {
          hooks.failedOnce[ctx.filePath] = true;
          reject(new Error('mock upload interrupted'));
          return;
        }
        resolve({ key: ctx.token.prefix + fileNameOf(ctx.filePath) });
        return;
      }
      ctx.onProgress(steps[index]);
      index += 1;
      setTimeout(tick, gap);
    };
    setTimeout(tick, 60 + hooks.slowMs);
  });
}

export function fileNameOf(path: string): string {
  const parts = path.split('/');
  return parts[parts.length - 1] || path;
}

export { COMPRESS_QUALITY, MAX_IMAGE_BYTES };
