import { COPY } from './constants';
import * as c from './queue-core';
import type { QueueDeps } from './queue-ports';
import { TokenBroker } from './token-broker';

const makeId = c.createIdFactory(Math.random().toString(36).slice(2, 8));

/** 适配层：判定全在 queue-core，这里只串压缩、凭证、上传与通知。 */
export class UploadQueue {
  private items: c.Item[] = [];
  private chain: Promise<unknown> = Promise.resolve();
  private broker: TokenBroker;
  /** 队列每次变化都把最新列表推给页面。 */
  onChange: ((items: c.Item[]) => void) | null = null;
  /** 失败原因留在队列表层，页面直接读，不靠一闪而过的 toast。 */
  notice = '';

  constructor(private deps: QueueDeps) {
    this.broker = new TokenBroker(deps.requestToken);
  }

  get count(): number { return this.items.length }

  /** 当前列表的浅拷贝，页面拿它算展示与门禁。 */
  list(): c.Item[] { return this.items.slice() }

  find(id: string): c.Item | undefined { return this.items.find((item) => item.id === id) }

  private set(next: c.Item[]): void {
    this.items = next;
    if (this.onChange) this.onChange(next.slice());
  }

  /** 串行链：同一时刻只有一张图在传，凭证、进度与重试不会互相踩。 */
  private run<T>(task: () => Promise<T>): Promise<T> {
    const next = this.chain.then(task, task);
    this.chain = next.then(() => undefined, () => undefined);
    return next;
  }

  remove(id: string): void { this.set(this.items.filter((item) => item.id !== id)) }
  moveLeft(id: string): void { this.set(c.moveItem(this.items, id, -1)) }
  moveRight(id: string): void { this.set(c.moveItem(this.items, id, 1)) }

  /** 重试只作废缓存，不吊销别的图已在用的凭证，因此排在后面的这张会重新取一次。 */
  retry(id: string): Promise<boolean> {
    this.broker.invalidate();
    return this.upload(id);
  }

  /** 单张上传：失败只影响这一张，原因写进 notice 等用户点重试。 */
  upload(id: string): Promise<boolean> {
    return this.run(async () => {
      const item = this.find(id);
      if (!item) return false;
      this.set(c.beginUpload(this.items, id));
      try {
        const token = await this.broker.acquire();
        const onProgress = (percent: number) => this.set(c.setProgress(this.items, id, percent));
        await this.deps.upload({ token, filePath: item.path, onProgress });
        this.notice = '';
        this.set(c.finish(this.items, id, true));
        return true;
      } catch (err) {
        this.notice = COPY.uploadFailed;
        this.set(c.finish(this.items, id, false));
        return false;
      }
    });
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
