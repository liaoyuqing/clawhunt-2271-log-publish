import { COPY, TEXT_MAX } from './constants';

export interface TextResult {
  value: string;
  length: number;
  truncated: boolean;
}

/** 按 Unicode 码点计数：emoji 算一个字，不会把代理对拆成两个。 */
export function countChars(value: string): number {
  return Array.from(value).length;
}

/** 输入框回写：超出上限直接截断，返回实际字符数与是否发生截断。 */
export function clampText(raw: string): TextResult {
  const chars = Array.from(raw ?? '');
  if (chars.length <= TEXT_MAX) {
    return { value: chars.join(''), length: chars.length, truncated: false };
  }
  return { value: chars.slice(0, TEXT_MAX).join(''), length: TEXT_MAX, truncated: true };
}

export interface TextValidation {
  ok: boolean;
  error: string;
}

/** 正文校验：1-1000 字，空内容不允许发布。 */
export function validateText(value: string): TextValidation {
  const length = countChars(value);
  if (length === 0) {
    return { ok: false, error: COPY.textRequired };
  }
  if (length > TEXT_MAX) {
    return { ok: false, error: COPY.textTooLong };
  }
  return { ok: true, error: '' };
}
