/** 页面决策集中在此：图片摘要、发布门禁、发布结果分流、离开确认。不引用 wx。 */
import { COPY } from './constants';
import { evaluateGate, tally } from './queue-core';
import type { Item } from './queue-core';
import { mapPublishError } from './error-map';
import { createDraftSnapshot, isDirty, shouldConfirmLeave } from './leave-guard';

export interface View { text: string; items: Item[]; tagCount: number; publishing: boolean }

/** 图片区摘要，与截图里的文案逐字一致。 */
export function summaryOf(items: Item[]): string {
  const s = tally(items);
  if (items.length === 0) return '最多 9 张，单张不超过 5MB';
  if (s.failedCount > 0) return '有 ' + s.failedCount + ' 张上传失败，点击图片可单独重试';
  if (s.uploadingCount > 0) return '正在上传，完成 ' + (items.length - s.uploadingCount) + '/' + items.length;
  return '全部 ' + items.length + ' 张已上传完成';
}

/** 按钮能不能点，与按钮上方那行提示语同源。 */
export function canPublish(view: View): { enabled: boolean; hint: string } {
  const gate = evaluateGate(view);
  const has = (reason: string) => gate.reasons.indexOf(reason) >= 0;
  if (gate.enabled) return { enabled: true, hint: '可以发布' };
  if (has('images_uploading')) return { enabled: false, hint: '图片上传中，全部完成后才可发布' };
  if (has('images_pending')) return { enabled: false, hint: '有图片未上传完成，请重试或删除' };
  if (has('text_invalid')) return { enabled: false, hint: '请填写 1-1000 字的内容' };
  if (has('tags_overflow')) return { enabled: false, hint: COPY.tagLimit };
  return { enabled: false, hint: '正在发布…' };
}

/** 队列一变要刷新的字段一次算完，页面不再自己拼。 */
export function viewOf(view: View) {
  const gate = canPublish(view);
  const s = tally(view.items);
  return { images: view.items, imageCount: view.items.length, summaryText: summaryOf(view.items), allUploaded: s.allUploaded, uploadingCount: s.uploadingCount, failedCount: s.failedCount, canPublish: gate.enabled, gateHint: gate.hint };
}

export interface Reply { ok: boolean; status?: string; statusCode?: number; code?: string; message?: string }
export interface Decision { to: 'feed' | 'pending' | 'inline' | 'notice'; message: string }

/**
 * 发布结果统一分流：published 回信息流、pending_review 留在原地提示、
 * CONTACT_NOT_ALLOWED 落成文本框下方红字、其余按错误码落到页头提示条。
 * 是否含联系方式由服务端判定，前端只做码到文案的映射。
 */
export function onPublishResult(reply: Reply): Decision {
  if (reply.ok) {
    if (reply.status === 'pending_review') return { to: 'pending', message: COPY.pendingReview };
    return { to: 'feed', message: '' };
  }
  if (reply.code === 'CONTACT_NOT_ALLOWED') return { to: 'inline', message: COPY.contactNotAllowed };
  const fault = mapPublishError({ statusCode: reply.statusCode, code: reply.code, message: reply.message });
  return { to: fault.placement === 'inline' ? 'inline' : 'notice', message: fault.message };
}

export interface LeaveState { text: string; imageCount: number; tagCount: number; activityId: string; published: boolean; submitting: boolean }

/** 有未发布内容才确认，已发布或正在提交直接放行。 */
export function onLeaveRequest(state: LeaveState): { confirm: boolean; message: string } {
  const decision = shouldConfirmLeave({ draft: createDraftSnapshot(state), published: state.published, submitting: state.submitting });
  return { confirm: decision.confirm, message: decision.confirm ? COPY.leaveConfirm : '' };
}

/** 系统级离开拦截与页内浮层共用同一份脏判据。 */
export function needsUnloadGuard(state: LeaveState): boolean {
  return !state.published && isDirty(createDraftSnapshot(state));
}
