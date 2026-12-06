import type { QueueDeps, UploadContext, UploadToken } from '../../miniprogram/core/queue-ports';
import { MAX_IMAGE_BYTES } from '../../miniprogram/core/constants';

export interface FakeFsEntry {
  path: string;
  size: number;
}

export interface UploadLog {
  filePath: string;
  progress: number[];
  ok: boolean;
}

const TOKEN: UploadToken = {
  uploadUrl: 'https://upload.mock.local/put',
  headers: { 'x-mock-token': 'mock-token' },
  prefix: 'mock/',
};

export interface DepsOptions {
  files: FakeFsEntry[];
  /** 压缩后体积；未列出的按原体积一半计算。 */
  compressedSizes?: Record<string, number>;
  /** 某个路径前 N 次上传故意失败，用来验证单张重试。 */
  failTimes?: Record<string, number>;
  slow?: boolean;
}

/**
 * 测试用的端口替身：脱离小程序运行时，只实现队列声明的三个能力。
 * prepare 会按 5MB 阈值决定是否走压缩，压缩后的路径登记为 <path>.min。
 */
export function makeDeps(options: DepsOptions): { deps: QueueDeps; logs: UploadLog[]; tokenCalls: () => number } {
  const files = new Map(options.files.map((f) => [f.path, f.size]));
  const compressed = options.compressedSizes ?? {};
  const remainingFails: Record<string, number> = { ...(options.failTimes ?? {}) };
  const logs: UploadLog[] = [];
  let tokens = 0;

  const deps: QueueDeps = {
    prepare: async (paths: string[]) => {
      const ready: { path: string; size: number }[] = [];
      let oversize = false;
      for (const path of paths) {
        const size = files.get(path);
        if (size === undefined) {
          throw new Error('no such file: ' + path);
        }
        if (size <= MAX_IMAGE_BYTES) {
          ready.push({ path, size });
          continue;
        }
        const next = path + '.min';
        const after = compressed[path] ?? Math.floor(size / 2);
        files.set(next, after);
        if (after > MAX_IMAGE_BYTES) {
          oversize = true;
          continue;
        }
        ready.push({ path: next, size: after });
      }
      return { ready, oversize };
    },
    requestToken: async () => {
      tokens += 1;
      return TOKEN;
    },
    upload: async (ctx: UploadContext) => {
      const log: UploadLog = { filePath: ctx.filePath, progress: [], ok: true };
      logs.push(log);
      ctx.onProgress(20);
      await new Promise((resolve) => setTimeout(resolve, options.slow ? 12 : 0));
      ctx.onProgress(65);
      const remaining = remainingFails[ctx.filePath] ?? 0;
      if (remaining > 0) {
        remainingFails[ctx.filePath] = remaining - 1;
        log.ok = false;
        throw new Error('network reset');
      }
      ctx.onProgress(100);
      log.progress.push(100);
      return { key: TOKEN.prefix + ctx.filePath };
    },
  };

  return { deps, logs, tokenCalls: () => tokens };
}

export function bigFile(path: string): FakeFsEntry {
  return { path, size: 8 * 1024 * 1024 };
}

export function smallFile(path: string): FakeFsEntry {
  return { path, size: 512 * 1024 };
}
