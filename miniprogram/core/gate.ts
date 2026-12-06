import { validateText } from './text';
import { MAX_TAGS } from './constants';

export interface GateInput {
  text: string;
  imageCount: number;
  uploadingCount: number;
  allUploaded: boolean;
  tagCount: number;
  publishing: boolean;
}

export interface GateState {
  enabled: boolean;
  reasons: string[];
}

/**
 * 发布按钮门禁：正文合法、图片全部到位、标签不超限、没有正在提交。
 * 只有在没有选图时才允许"零图纯文字"，一旦选了图就必须张张到位。
 * 失败的上传不算到位（allUploaded 为 false），用户删掉该张或重试成功后自然放行，
 * 不再单独按失败数量拦一道，避免与"失败可单独重试"的设计互相打架。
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
  if (input.tagCount > MAX_TAGS) {
    reasons.push('tags_overflow');
  }
  return { enabled: reasons.length === 0, reasons };
}
