import type { ApiFault } from '../core/error-map';

/** 后端业务错误：把 HTTP 状态与业务 code 一起带到页面，交给 mapPublishError 映射文案。 */
export class ApiError extends Error {
  readonly fault: ApiFault;

  constructor(fault: ApiFault) {
    super(fault.message ?? 'request failed');
    this.name = 'ApiError';
    this.fault = fault;
  }
}

export function toFault(err: unknown): ApiFault {
  if (err instanceof ApiError) {
    return err.fault;
  }
  if (err instanceof Error) {
    return { statusCode: 0, message: err.message };
  }
  return { statusCode: 0 };
}
