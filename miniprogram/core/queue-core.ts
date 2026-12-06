/** 队列纯逻辑：上限、压缩判定、进度、排序与门禁。零 wx 依赖。 */
import { MAX_IMAGES, MAX_IMAGE_BYTES, MAX_TAGS, TEXT_MAX } from './constants';
export interface Item { id: string; path: string; size: number; attempts: number; status: 'pending' | 'uploading' | 'done' | 'failed'; progress: number }
export type Reject = { reason: 'limit' | 'oversize'; path: string };
// compressImage 不保证达标：超限才压，压完用 afterCompress 复测。
export function needsCompress(size: number): boolean { return size > MAX_IMAGE_BYTES }
export function afterCompress(size: number): { ok: boolean; size: number } { return { ok: size <= MAX_IMAGE_BYTES, size } }
// id 只用于渲染去重，不是凭据。
export function createIdFactory(salt: string): () => string {
  let n = 0;
  return () => 'img-' + salt + '-' + (++n).toString(36);
}
// size 是压缩后实测体积：压完仍超限的在这里拒收。
export function addFiles(items: Item[], files: { path: string; size: number }[], makeId: () => string) {
  const next = items.slice();
  const rejected: Reject[] = [];
  for (const f of files) {
    if (next.length >= MAX_IMAGES) rejected.push({ reason: 'limit', path: f.path });
    else if (f.size > MAX_IMAGE_BYTES) rejected.push({ reason: 'oversize', path: f.path });
    else next.push({ id: makeId(), path: f.path, size: f.size, attempts: 0, status: 'pending', progress: 0 });
  }
  return { items: next, rejected };
}
const patch = (items: Item[], id: string, next: Partial<Item>) => items.map((it) => (it.id === id ? { ...it, ...next } : it));
const countOf = (items: Item[], status: Item['status']) => items.filter((it) => it.status === status).length;
export function moveItem(items: Item[], id: string, dir: -1 | 1): Item[] {
  const from = items.findIndex((it) => it.id === id);
  const to = from + dir;
  if (from < 0 || to < 0 || to >= items.length) return items;
  const next = items.slice();
  next.splice(to, 0, next.splice(from, 1)[0]);
  return next;
}
export function beginUpload(items: Item[], id: string): Item[] {
  const before = items.find((it) => it.id === id) || { attempts: 0 };
  return patch(items, id, { status: 'uploading', progress: 0, attempts: before.attempts + 1 });
}
export function setProgress(items: Item[], id: string, percent: number): Item[] {
  return patch(items, id, { progress: Math.max(0, Math.min(100, Math.round(percent))) });
}
export function finish(items: Item[], id: string, ok: boolean): Item[] {
  return patch(items, id, ok ? { status: 'done', progress: 100 } : { status: 'failed' });
}
// 失败图不算到位：重试成功或删掉该张后才算全部就绪。
export function tally(items: Item[]) {
  const done = countOf(items, 'done');
  // 零图片也是「全部到位」：与 evaluateGate 的 images_pending 判据保持同一语义。
  return { allUploaded: done === items.length, failedCount: countOf(items, 'failed'), uploadingCount: countOf(items, 'uploading') };
}
// 门禁：reasons 只说明为何不能发，提示文案由调用方映射。
export function evaluateGate(input: { text: string; items: Item[]; tagCount: number; publishing: boolean }) {
  const reasons: string[] = [];
  const done = countOf(input.items, 'done');
  const length = Array.from(input.text).length;
  if (input.publishing) reasons.push('publishing');
  if (length === 0 || length > TEXT_MAX) reasons.push('text_invalid');
  if (input.items.length > 0 && done !== input.items.length) reasons.push('images_pending');
  if (countOf(input.items, 'uploading') > 0) reasons.push('images_uploading');
  if (input.tagCount > MAX_TAGS) reasons.push('tags_overflow');
  return { enabled: reasons.length === 0, reasons };
}
