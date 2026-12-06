import { COPY } from './constants';
import * as c from './queue-core';
import type { QueueDeps, UploadToken } from './queue-ports';

const makeId = c.createIdFactory(Math.random().toString(36).slice(2, 8));

/** 适配层：判定全在 queue-core，这里只串压缩、凭证、上传与通知。 */
export class UploadQueue {
  private items: c.Item[] = [];
  private ticket: Promise<UploadToken> | null = null;
  /** 队列每次变化都把最新列表推给页面。 */
  onChange: ((items: c.Item[]) => void) | null = null;

  constructor(private deps: QueueDeps) {}

  get count(): number { return this.items.length }

  /** 当前列表的浅拷贝，页面拿它算展示与门禁。 */
  list(): c.Item[] { return this.items.slice() }

  find(id: string): c.Item | undefined {
    return this.items.find((item) => item.id === id);
  }

  private set(next: c.Item[]): void {
    this.items = next;
    if (this.onChange) this.onChange(next.slice());
  }

  remove(id: string): void { this.set(this.items.filter((item) => item.id !== id)) }
  moveLeft(id: string): void { this.set(c.moveItem(this.items, id, -1)) }
  moveRight(id: string): void { this.set(c.moveItem(this.items, id, 1)) }
  retry(id: string): Promise<boolean> { return this.upload(id, true) }

  /** 单张上传：失败只影响这一张，等用户点重试；凭证在成功链路上只申请一次。 */
  async upload(id: string, fresh = false): Promise<boolean> {
    const item = this.find(id);
    if (!item) return false;
    if (fresh) this.ticket = null;
    this.set(c.beginUpload(this.items, id));
    const onProgress = (percent: number) => this.set(c.setProgress(this.items, id, percent));
    try {
      this.ticket = this.ticket || this.deps.requestToken();
      await this.deps.upload({ token: await this.ticket, filePath: item.path, onProgress });
      this.set(c.finish(this.items, id, true));
      return true;
    } catch (err) {
      this.set(c.finish(this.items, id, false));
      return false;
    }
  }

  /** 选图：压缩交给 deps，上限与顺序交给纯函数，新图按顺序逐张上传。 */
  async addFiles(paths: string[]): Promise<{ addedIds: string[]; message: string }> {
    const { ready, oversize } = await this.deps.prepare(paths);
    const before = this.items.length;
    const { items, rejected } = c.addFiles(this.items, ready, makeId);
    this.set(items);
    const addedIds = items.slice(before).map((item) => item.id);
    for (const id of addedIds) await this.upload(id);
    const blocked = rejected.some((item) => item.reason === 'limit');
    return { addedIds, message: blocked ? COPY.imageLimit : oversize ? COPY.imageTooLarge : '' };
  }
}
