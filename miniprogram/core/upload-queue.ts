import { COPY, COMPRESS_QUALITY, MAX_IMAGES, MAX_IMAGE_BYTES } from './constants';

export type ItemStatus = 'uploading' | 'failed' | 'done';

/** 队列里的单张图片。localPath 在压缩后会指向新的临时文件。 */
export interface QueueItem {
  id: string;
  localPath: string;
  size: number;
  status: ItemStatus;
  progress: number;
  attempts: number;
  error: string;
}

export interface SkippedFile {
  path: string;
  reason: string;
}

export interface AddResult {
  items: QueueItem[];
  addedIds: string[];
  blockedByLimit: number;
  skipped: SkippedFile[];
  message: string;
}

export interface UploadToken {
  uploadUrl: string;
  headers: Record<string, string>;
  prefix: string;
}

export interface UploadContext {
  token: UploadToken;
  filePath: string;
  onProgress: (percent: number) => void;
}

export interface UploadOutcome {
  key: string;
}

/** 页面注入的 wx 能力端口，测试里用普通函数替身，队列不直接引用 wx 全局。 */
export interface QueueDeps {
  stat: (filePath: string) => Promise<number>;
  compress: (filePath: string, quality: number) => Promise<string>;
  requestToken: () => Promise<UploadToken>;
  upload: (ctx: UploadContext) => Promise<UploadOutcome>;
  now?: () => number;
}

export interface QueueSnapshot {
  items: QueueItem[];
  allUploaded: boolean;
  uploading: boolean;
  failedCount: number;
  uploadingCount: number;
}

function toSnapshot(items: QueueItem[]): QueueSnapshot {
  const done = items.filter((item) => item.status === 'done').length;
  const failed = items.filter((item) => item.status === 'failed').length;
  const uploading = items.filter((item) => item.status === 'uploading').length;
  return {
    items: items.map((item) => ({ ...item })),
    allUploaded: items.length > 0 && done === items.length,
    uploading: uploading > 0,
    failedCount: failed,
    uploadingCount: uploading,
  };
}

let seq = 0;
function nextId(now: () => number): string {
  seq += 1;
  return 'img-' + now().toString(36) + '-' + seq;
}

export class UploadQueue {
  private items: QueueItem[] = [];
  private deps: QueueDeps;
  private listeners: Array<(snapshot: QueueSnapshot) => void> = [];
  private tokenPromise: Promise<UploadToken> | null = null;

  constructor(deps: QueueDeps) {
    this.deps = deps;
  }

  subscribe(listener: (snapshot: QueueSnapshot) => void): () => void {
    this.listeners.push(listener);
    listener(this.snapshot());
    return () => {
      this.listeners = this.listeners.filter((item) => item !== listener);
    };
  }

  private emit(): void {
    const snapshot = this.snapshot();
    this.listeners.forEach((listener) => listener(snapshot));
  }

  snapshot(): QueueSnapshot {
    return toSnapshot(this.items);
  }

  get count(): number {
    return this.items.length;
  }

  /** 选图入口：先卡 9 张上限，再对超 5MB 的图压缩，压缩后仍超限的跳过并给出提示。 */
  async addFiles(paths: string[]): Promise<AddResult> {
    const now = this.deps.now ?? (() => Date.now());
    const room = MAX_IMAGES - this.items.length;
    const accepted = paths.slice(0, Math.max(room, 0));
    const blockedByLimit = Math.max(paths.length - accepted.length, 0);
    const added: QueueItem[] = [];
    const skipped: SkippedFile[] = [];

    for (const rawPath of accepted) {
      let filePath = rawPath;
      let size = await this.deps.stat(filePath);
      if (size > MAX_IMAGE_BYTES) {
        try {
          filePath = await this.deps.compress(filePath, COMPRESS_QUALITY);
          size = await this.deps.stat(filePath);
        } catch (err) {
          skipped.push({ path: rawPath, reason: COPY.imageTooLarge });
          continue;
        }
        if (size > MAX_IMAGE_BYTES) {
          skipped.push({ path: rawPath, reason: COPY.imageTooLarge });
          continue;
        }
      }
      const item: QueueItem = {
        id: nextId(now),
        localPath: filePath,
        size,
        status: 'uploading',
        progress: 0,
        attempts: 0,
        error: '',
      };
      this.items.push(item);
      added.push(item);
    }

    let message = '';
    if (blockedByLimit > 0) {
      message = COPY.imageLimit;
    } else if (skipped.length > 0) {
      message = skipped[0].reason;
    }

    this.items = this.items.map((item) => ({ ...item }));
    this.emit();
    return {
      items: this.items.slice(),
      addedIds: added.map((item) => item.id),
      blockedByLimit,
      skipped,
      message,
    };
  }

  find(id: string): QueueItem | undefined {
    return this.items.find((item) => item.id === id);
  }

  indexOf(id: string): number {
    return this.items.findIndex((item) => item.id === id);
  }

  remove(id: string): QueueSnapshot {
    this.items = this.items.filter((item) => item.id !== id);
    this.emit();
    return this.snapshot();
  }

  /** 左移一位：已经在最左时返回 false，页面据此不抖动。 */
  moveLeft(id: string): boolean {
    const index = this.indexOf(id);
    if (index <= 0) {
      return false;
    }
    const next = this.items.slice();
    const [item] = next.splice(index, 1);
    next.splice(index - 1, 0, item);
    this.items = next;
    this.emit();
    return true;
  }

  moveRight(id: string): boolean {
    const index = this.indexOf(id);
    if (index < 0 || index >= this.items.length - 1) {
      return false;
    }
    const next = this.items.slice();
    const [item] = next.splice(index, 1);
    next.splice(index + 1, 0, item);
    this.items = next;
    this.emit();
    return true;
  }

  private patch(id: string, patch: Partial<QueueItem>): void {
    this.items = this.items.map((item) => (item.id === id ? { ...item, ...patch } : item));
    this.emit();
  }

  /** 取一次上传凭证并缓存；失败时清空缓存，下一次重试重新申请。 */
  private token(): Promise<UploadToken> {
    if (!this.tokenPromise) {
      this.tokenPromise = this.deps.requestToken().catch((err) => {
        this.tokenPromise = null;
        throw err;
      });
    }
    return this.tokenPromise;
  }

  /** 单张上传；失败只影响这一张，保留在队列里等用户点重试。 */
  async upload(id: string): Promise<boolean> {
    const item = this.find(id);
    if (!item) {
      return false;
    }
    // 本次尝试的序号只在这里算一次，三处状态更新共用，避免被读成「一次失败加两次」。
    const nextAttempt = item.attempts + 1;
    this.patch(id, { status: 'uploading', progress: 0, attempts: nextAttempt, error: '' });
    try {
      const token = await this.token();
      const outcome = await this.deps.upload({
        token,
        filePath: item.localPath,
        onProgress: (percent) => {
          const safe = Math.max(0, Math.min(100, Math.round(percent)));
          this.patch(id, { progress: safe });
        },
      });
      this.patch(id, { status: 'done', progress: 100, error: '', attempts: nextAttempt });
      return true;
    } catch (err) {
      const message = err instanceof Error && err.message ? err.message : COPY.uploadFailed;
      this.patch(id, { status: 'failed', error: message, attempts: nextAttempt });
      return false;
    }
  }

  /** 单独重试一张上传失败的图。 */
  async retry(id: string): Promise<boolean> {
    const item = this.find(id);
    if (!item || item.status === 'uploading') {
      return false;
    }
    this.tokenPromise = null;
    return this.upload(id);
  }

  /** 批量上传新加入的图，串行执行避免同时打满对象存储。 */
  async uploadAll(ids: string[]): Promise<QueueSnapshot> {
    for (const id of ids) {
      const item = this.find(id);
      if (item && item.status !== 'done') {
        await this.upload(id);
      }
    }
    return this.snapshot();
  }

  reset(): QueueSnapshot {
    this.items = [];
    this.tokenPromise = null;
    this.emit();
    return this.snapshot();
  }
}
