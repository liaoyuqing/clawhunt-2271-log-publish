/** 适配层与页面之间共享的端口类型，方便单测注入替身。 */

export interface UploadToken { uploadUrl: string; headers: Record<string, string>; prefix: string }

export interface UploadContext { token: UploadToken; filePath: string; onProgress: (percent: number) => void }

/** 压缩与体积探测在 wx 层实现，纯逻辑层只消费结果。 */
export interface QueueDeps {
  prepare: (paths: string[]) => Promise<{ ready: { path: string; size: number }[]; oversize: boolean }>;
  requestToken: () => Promise<UploadToken>;
  upload: (context: UploadContext) => Promise<{ key: string }>;
}
