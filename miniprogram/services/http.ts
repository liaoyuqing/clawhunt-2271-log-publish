import { API_BASE, MOCK_MODE } from './config';
import { ApiError } from './api-error';

export interface RawResponse {
  statusCode: number;
  data: unknown;
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  data?: Record<string, unknown> | object;
  header?: Record<string, string>;
}

/** 统一的 wx.request 封装；mock 模式下由调用方自己返回假响应，不经过这里。 */
export function request(path: string, options: RequestOptions = {}): Promise<RawResponse> {
  return new Promise((resolve, reject) => {
    wx.request({
      url: API_BASE + path,
      method: options.method ?? 'GET',
      data: options.data,
      header: Object.assign({ 'content-type': 'application/json' }, options.header ?? {}),
      success: (res) => resolve({ statusCode: res.statusCode, data: res.data }),
      fail: (err) => reject(new ApiError({ statusCode: 0, message: err.errMsg })),
    });
  });
}

/** 把 HTTP 层的结果翻成"数据或抛 ApiError"，页面只处理成功值与 ApiError。 */
export function unwrap<T>(res: RawResponse): T {
  const body = res.data as { code?: string; message?: string; data?: T } | null;
  if (res.statusCode >= 200 && res.statusCode < 300) {
    if (body && typeof body === 'object' && 'data' in body && body.data !== undefined) {
      return body.data as T;
    }
    return body as unknown as T;
  }
  throw new ApiError({
    statusCode: res.statusCode,
    code: body && typeof body === 'object' ? body.code : undefined,
    message: body && typeof body === 'object' ? body.message : undefined,
  });
}

export function isMock(): boolean {
  return MOCK_MODE;
}