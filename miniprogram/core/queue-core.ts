/** 队列纯逻辑：上限、进度、排序与门禁，不引用 wx。 */
import { MAX_IMAGES, MAX_IMAGE_BYTES, MAX_TAGS, TEXT_MAX } from './constants';

export type ItemStatus = 'pending' | 'uploading' | 'done' | 'failed';
export interface Item { id: string; path: string; size: number; attempts: number; status: ItemStatus; progress: number }
export type Reject = { reason: 'limit' | 'oversize'; path: string };

// 队列 id 只用于渲染与去重，不是权限凭据；对象名由后端签发。
export function createIdFactory(salt: string): () => string {
  let n = 0;
  return () => 'img-' + salt + '-' + (++n).toString(36);
}

// 入队先卡九张、再卡单张 5MB，被拒的图连原因回给页面。
export function addFiles(items: Item[], incoming: { path: string; size: number }[], makeId: () => string) {
  const next = items.slice();
  const rejected: Reject[] = [];
  for (const file of incoming) {
    if (next.length >= MAX_IMAGES) rejected.push({ reason: 'limit', path: file.path });
    else if (file.size > MAX_IMAGE_BYTES) rejected.push({ reason: 'oversize', path: file.path });
    else next.push({ id: makeId(), path: file.path, size: file.size, attempts: 0, status: 'pending', progress: 0 });
  }
  return { items: next, rejected };
}

// 移动一位，越界原样返回。
export function moveItem(items: Item[], id: string, dir: -1 | 1): Item[] {
  const from = items.findIndex((item) => item.id === id);
  const to = from + dir;
  if (from < 0 || to < 0 || to >= items.length) return items;
  const next = items.slice();
  next.splice(to, 0, next.splice(from, 1)[0]);
  return next;
}

const patch = (items: Item[], id: string, next: Partial<Item>) =>
  items.map((item) => (item.id === id ? { ...item, ...next } : item));

export function beginUpload(items: Item[], id: string): Item[] {
  const before = items.find((item) => item.id === id) || { attempts: 0 };
  return patch(items, id, { status: 'uploading', progress: 0, attempts: before.attempts + 1 });
}

export function setProgress(items: Item[], id: string, percent: number): Item[] {
  return patch(items, id, { progress: Math.max(0, Math.min(100, Math.round(percent))) });
}

export function finish(items: Item[], id: string, ok: boolean): Item[] {
  return patch(items, id, ok ? { status: 'done', progress: 100 } : { status: 'failed' });
}

export function tally(items: Item[]) {
  const count = (status: string) => items.filter((item) => item.status === status).length;
  const done = count('done');
  return { allUploaded: done > 0 && done === items.length, failedCount: count('failed'), uploadingCount: count('uploading') };
}

/** 发布门禁：失败图不算到位，重试成功或删掉该张后放行。 */
export function evaluateGate(input: { text: string; items: Item[]; tagCount: number; publishing: boolean }) {
  const reasons: string[] = [];
  const length = Array.from(input.text).length;
  const done = input.items.filter((item) => item.status === 'done').length;
  if (input.publishing) reasons.push('publishing');
  if (length === 0 || length > TEXT_MAX) reasons.push('text_invalid');
  if (input.items.length > 0 && done !== input.items.length) reasons.push('images_pending');
  if (input.items.some((item) => item.status === 'uploading')) reasons.push('images_uploading');
  if (input.tagCount > MAX_TAGS) reasons.push('tags_overflow');
  return { enabled: reasons.length === 0, reasons };
}