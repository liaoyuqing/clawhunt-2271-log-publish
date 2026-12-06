import { COPY } from './constants';

export type PublishErrorKind =
  | 'contact'
  | 'rate_limited'
  | 'validation'
  | 'network'
  | 'server'
  | 'unknown';

export type ErrorPlacement = 'inline' | 'toast' | 'none';

export interface ApiFault {
  statusCode?: number;
  code?: string;
  message?: string;
}

export interface PublishErrorState {
  kind: PublishErrorKind;
  message: string;
  placement: ErrorPlacement;
  retryable: boolean;
}

const CONTACT_CODE = 'CONTACT_NOT_ALLOWED';

/** 把后端错误映射成"放在哪、显示什么、能不能重试"，页面只负责渲染。 */
export function mapPublishError(fault: ApiFault): PublishErrorState {
  const code = fault.code ?? '';
  const status = fault.statusCode ?? 0;
  if (code === CONTACT_CODE) {
    return {
      kind: 'contact',
      message: COPY.contactNotAllowed,
      placement: 'inline',
      retryable: true,
    };
  }
  // 422/400 只说明「校验没过」，具体原因看 code；只有 CONTACT_NOT_ALLOWED 才提示联系方式。
  if (status === 422 || status === 400) {
    return {
      kind: 'validation',
      message: fault.message && fault.message.length > 0 ? fault.message : '内容不符合要求',
      placement: 'inline',
      retryable: true,
    };
  }
  if (status === 429) {
    return {
      kind: 'rate_limited',
      message: COPY.rateLimited,
      placement: 'toast',
      retryable: false,
    };
  }
  if (status >= 500) {
    return {
      kind: 'server',
      message: '服务暂时不可用，请稍后重试',
      placement: 'toast',
      retryable: true,
    };
  }
  if (status === 0) {
    return {
      kind: 'network',
      message: '网络连接失败，请检查网络后重试',
      placement: 'toast',
      retryable: true,
    };
  }
  return {
    kind: 'unknown',
    message: fault.message && fault.message.length > 0 ? fault.message : '发布失败，请稍后重试',
    placement: 'toast',
    retryable: true,
  };
}

export type PublishStatus = 'published' | 'pending_review';

export interface PublishSuccess {
  status: PublishStatus;
  postId: string;
  pendingNotice: string;
}

/** 发布成功后的两种终态：直接可见 / 等审核，页面据此决定回信息流还是留在原地提示。 */
export function readPublishSuccess(payload: { status?: string; id?: string }): PublishSuccess {
  const status: PublishStatus = payload.status === 'pending_review' ? 'pending_review' : 'published';
  return {
    status,
    postId: payload.id ?? '',
    pendingNotice: status === 'pending_review' ? COPY.pendingReview : '',
  };
}
