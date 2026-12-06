/** 单条动态的正文上限（按字符计数，与 Array.from 一致）。 */
export const TEXT_MAX = 1000;

/** 一次最多九张图。 */
export const MAX_IMAGES = 9;

/** 单张图片直传上限 5MB。 */
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

/** 超过上限时先按该质量压缩，压缩目标 2MB 留出安全余量。 */
export const COMPRESS_QUALITY = 60;
export const COMPRESS_TARGET_BYTES = 2 * 1024 * 1024;

/** 标签多选上限。 */
export const MAX_TAGS = 3;

/** 固定的 UI 文案，页面与测试共用同一份常量，避免两边漂移。 */
export const COPY = {
  placeholder: '分享你的近况，请勿留联系方式',
  imageLimit: '最多只能上传 9 张图片',
  imageTooLarge: '图片压缩后仍超过 5MB，已跳过',
  textRequired: '请输入内容',
  textTooLong: '内容不能超过 1000 字',
  contactNotAllowed: '内容包含联系方式，请修改后重试',
  rateLimited: '今天发布次数已达上限',
  pendingReview: '已提交，审核通过后展示',
  leaveConfirm: '放弃编辑？',
  tagLimit: '最多选择 3 个标签',
  uploadFailed: '上传失败，请重试',
} as const;
