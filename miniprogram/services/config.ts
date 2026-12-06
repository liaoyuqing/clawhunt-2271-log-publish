/**
 * 运行时配置。
 *
 * MOCK_MODE 为 true 时不打真实网络：上传凭证、直传、发布、活动列表全部走本地 mock，
 * 便于在开发者工具里演示与截图。接真实后端时把 MOCK_MODE 改成 false，并把 API_BASE
 * 指向自己的网关即可，页面与队列代码不需要改动。
 */
export const MOCK_MODE = true;

/** 后端网关地址（mock 模式下不会被请求）。 */
export const API_BASE = 'https://api.example.com';

/** 对象存储直传的字段名，与后端 upload-token 返回的 form 字段对应。 */
export const UPLOAD_FILE_FIELD = 'file';

/** 订阅消息模板 id：审核结果通知由另单实现，这里只预留授权调用点。 */
export const SUBSCRIBE_TEMPLATE_ID = 'TPL_REVIEW_RESULT_PLACEHOLDER';
