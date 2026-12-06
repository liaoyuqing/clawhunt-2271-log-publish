import { validateText } from './text';
import { MAX_TAGS } from './constants';

export interface GateInput {
  text: string;
  imageCount: number;
  uploadingCount: number;
  failedCount: number;
  allUploaded: boolean;
  tagCount: number;
  publishing: boolean;
}

export interface GateState {
  enabled: boolean;
  reasons: string[];
}

/**
 * 发布按钮门禁：正文合法、全部图片已上传、无失败图、标签不超限、没有正在提交。
 * 只有在没有选图时才允许"零图纯文字"，一旦选了图就必须张张到齐。
 */
export function evaluateGate(input: GateInput): GateState {
  const reasons: string[] = [];
  if (input.publishing) {
    reasons.push('publishing');
  }
  if (!validateText(input.text).ok) {
    reasons.push('text_invalid');
  }
  if (input.imageCount > 0 && !input.allUploaded) {
    reasons.push('images_pending');
  }
  if (input.uploadingCount > 0) {
    reasons.push('images_uploading');
  }
  if (input.failedCount > 0) {
    reasons.push('images_failed');
  }
  if (input.tagCount > MAX_TAGS) {
    reasons.push('tags_overflow');
  }
  return { enabled: reasons.length === 0, reasons };
}
