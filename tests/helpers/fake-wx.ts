import type { QueueDeps, UploadContext, UploadOutcome, UploadToken } from '../../miniprogram/core/upload-queue';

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
 * 测试用的 wx 替身端口：完全脱离小程序运行时，只实现队列声明的五个能力。
 * compress 会把路径改写成 <path>.min，并登记压缩后的体积。
 */
export function makeDeps(options: DepsOptions): { deps: QueueDeps; logs: UploadLog[]; tokenCalls: () => number } {
  const files = new Map(options.files.map((f) => [f.path, f.size]));
  const compressed = options.compressedSizes ?? {};
  const remainingFails: Record<string, number> = { ...(options.failTimes ?? {}) };
  const logs: UploadLog[] = [];
  let tokens = 0;
  let clock = 0;

  const deps: QueueDeps = {
    now: () => {
      clock += 1;
      return 1700000000000 + clock;
    },
    stat: async (filePath: string) => {
      const size = files.get(filePath);
      if (size === undefined) {
        throw new Error('no such file: ' + filePath);
      }
      return size;
    },
    compress: async (filePath: string, quality: number) => {
      if (quality <= 0 || quality > 100) {
        throw new Error('bad quality');
      }
      const next = filePath + '.min';
      const source = files.get(filePath) ?? 0;
      files.set(next, compressed[filePath] ?? Math.floor(source / 2));
      return next;
    },
    requestToken: async () => {
      tokens += 1;
      return TOKEN;
    },
    upload: async (ctx: UploadContext): Promise<UploadOutcome> => {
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
