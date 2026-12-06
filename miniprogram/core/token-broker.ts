/** 凭证缓存：同一批上传共用一份 token，重试只换下一次取用的凭据。 */
import type { UploadToken } from './queue-ports';

export class TokenBroker {
  private cached: Promise<UploadToken> | null = null;

  constructor(private request: () => Promise<UploadToken>) {}

  /** 作废缓存只影响下一次 acquire：已在飞的上传继续用它手里那份凭证。 */
  invalidate(): void { this.cached = null }

  acquire(): Promise<UploadToken> {
    if (!this.cached) {
      const pending = this.request();
      // 取凭证失败不能把失败结果缓存下来，否则这一批图都会跟着失败。
      this.cached = pending.catch((err) => {
        this.cached = null;
        throw err;
      });
    }
    return this.cached;
  }
}
