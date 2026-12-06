import { COPY } from './constants';
import { countChars } from './text';

export interface DraftSnapshot {
  text: string;
  imageCount: number;
  tagCount: number;
  activityId: string;
}

/** 页面卸载前用来判断"有没有未发布内容"的快照。 */
export function createDraftSnapshot(input: {
  text: string;
  imageCount: number;
  tagCount: number;
  activityId?: string;
}): DraftSnapshot {
  return {
    text: input.text ?? '',
    imageCount: input.imageCount ?? 0,
    tagCount: input.tagCount ?? 0,
    activityId: input.activityId ?? '',
  };
}

/** 任何一处有内容都算脏；只有全空时才允许静默返回。 */
export function isDirty(draft: DraftSnapshot): boolean {
  return countChars(draft.text.trim()) > 0 || draft.imageCount > 0 || draft.tagCount > 0 || draft.activityId !== '';
}

export interface LeaveContext {
  draft: DraftSnapshot;
  published: boolean;
  submitting: boolean;
}

export interface LeaveDecision {
  confirm: boolean;
  title: string;
}

/** 已发布成功或正在提交时不弹窗；有其他脏内容时弹"放弃编辑？"。 */
export function shouldConfirmLeave(ctx: LeaveContext): LeaveDecision {
  if (ctx.published || ctx.submitting) {
    return { confirm: false, title: '' };
  }
  if (!isDirty(ctx.draft)) {
    return { confirm: false, title: '' };
  }
  return { confirm: true, title: COPY.leaveConfirm };
}
