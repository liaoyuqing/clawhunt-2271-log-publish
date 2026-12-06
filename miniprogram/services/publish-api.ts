import { API_BASE, MOCK_MODE, SUBSCRIBE_TEMPLATE_ID, UPLOAD_FILE_FIELD } from './config';
import { ApiError } from './api-error';
import { MOCK_ACTIVITIES } from '../core/activity';
import type { ActivityOption } from '../core/activity';
import { request, unwrap } from './http';

/** 上传凭证：直传对象存储所需的地址、签名头与对象前缀。 */
export interface UploadToken {
  uploadUrl: string;
  headers: Record<string, string>;
  prefix: string;
}

export interface PublishPayload {
  content: string;
  images: string[];
  tags: string[];
  activityId: string;
}

export interface PublishResult {
  id: string;
  status: 'published' | 'pending_review';
}

/** mock 场景开关的存储键：开发者工具里可以改它来复现 422 / 429 与待审核。 */
export const SCENARIO_KEY = 'mini.posts.scenario';

export type Scenario = 'published' | 'pending_review' | 'contact' | 'rate_limit';

export function readScenario(): Scenario {
  const raw = wx.getStorageSync(SCENARIO_KEY);
  if (raw === 'pending_review' || raw === 'contact' || raw === 'rate_limit') {
    return raw;
  }
  return 'published';
}

function mockDelay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** 上传凭证：真实环境 POST /api/mini/posts/upload-token，返回直传地址与表单签名。 */
export async function fetchUploadToken(): Promise<UploadToken> {
  if (MOCK_MODE) {
    await mockDelay(120);
    return {
      uploadUrl: API_BASE + '/mock-bucket',
      headers: { 'x-mock-token': 'mock-token' },
      prefix: 'mock/',
    };
  }
  return unwrap<UploadToken>(await request('/api/mini/posts/upload-token', { method: 'POST' }));
}

// mock 模式的自增序号：只为让列表里两条动态的 id 不同，不承担唯一性保证。
let mockSeq = 0;

/** 发布：mock 模式按本地场景开关返回，真实模式走 POST /api/mini/posts。 */
export async function submitPost(payload: PublishPayload): Promise<PublishResult> {
  if (MOCK_MODE) {
    await mockDelay(320);
    const scenario = readScenario();
    if (scenario === 'contact') {
      throw new ApiError({ statusCode: 422, code: 'CONTACT_NOT_ALLOWED', message: 'contact not allowed' });
    }
    if (scenario === 'rate_limit') {
      throw new ApiError({ statusCode: 429, code: 'RATE_LIMITED', message: 'too many requests' });
    }
    return { id: 'post-' + (++mockSeq).toString(36), status: scenario };
  }
  return unwrap<PublishResult>(await request('/api/mini/posts', { method: 'POST', data: payload }));
}

/** 关联活动候选：mock 模式返回本地"已报名且已签到"列表，真实模式走后端接口。 */
export async function fetchActivities(): Promise<ActivityOption[]> {
  if (MOCK_MODE) {
    await mockDelay(80);
    return MOCK_ACTIVITIES.slice();
  }
  return unwrap<ActivityOption[]>(await request('/api/mini/activities?status=checked_in'));
}

/**
 * 订阅消息授权：审核结果通知由另单实现，这里只预留调用点。
 * 另单交付真实模板后替换 SUBSCRIBE_TEMPLATE_ID 即可，页面无需改动。
 */
export function requestReviewSubscribe(): Promise<boolean> {
  return new Promise((resolve) => {
    if (!SUBSCRIBE_TEMPLATE_ID) {
      resolve(false);
      return;
    }
    wx.requestSubscribeMessage({
      tmplIds: [SUBSCRIBE_TEMPLATE_ID],
      success: (res) => resolve(res[SUBSCRIBE_TEMPLATE_ID] === 'accept'),
      fail: () => resolve(false),
    });
  });
}

export { UPLOAD_FILE_FIELD };
