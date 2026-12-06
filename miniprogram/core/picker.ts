import { COPY, MAX_IMAGES } from './constants';

/** wx.chooseMedia 的最小可用形状，测试用一个普通对象替身即可满足。 */
export interface ChooseMediaOption {
  count: number;
  mediaType: string[];
  sizeType: string[];
  sourceType: string[];
  success: (res: { tempFiles: Array<{ tempFilePath: string }> }) => void;
  fail: (err: unknown) => void;
}

export interface ChooseMediaLike {
  chooseMedia: (option: ChooseMediaOption) => void;
}

export interface PickPlan {
  count: number;
  blocked: boolean;
  message: string;
}

export interface PickOutcome {
  paths: string[];
  blocked: boolean;
  message: string;
  requested: number;
}

/**
 * 选图名额：相册只能要剩余的空位。
 * 已经满 9 张时 count 为 0，直接拦在打开相册之前。
 */
export function planPick(selected: number): PickPlan {
  const room = Math.max(0, MAX_IMAGES - selected);
  return {
    count: room,
    blocked: room === 0,
    message: room === 0 ? COPY.imageLimit : '',
  };
}

/**
 * 用注入的 chooseMedia 走一次选图。
 * mediaType 固定 image、sizeType 固定 compressed，count 取剩余名额；
 * 满员时不调用相册，直接返回"最多只能上传 9 张图片"。
 */
export function pickImages(wxLike: ChooseMediaLike, selected: number): Promise<PickOutcome> {
  const plan = planPick(selected);
  if (plan.blocked) {
    return Promise.resolve({ paths: [], blocked: true, message: plan.message, requested: 0 });
  }
  return new Promise<PickOutcome>((resolve) => {
    wxLike.chooseMedia({
      count: plan.count,
      mediaType: ['image'],
      sizeType: ['compressed'],
      sourceType: ['album', 'camera'],
      success: (res) => {
        const paths = (res.tempFiles || []).map((file) => file.tempFilePath);
        resolve({ paths, blocked: false, message: '', requested: plan.count });
      },
      // 用户主动取消相册不算错误，回调里既没有路径也不提示。
      fail: () => resolve({ paths: [], blocked: false, message: '', requested: plan.count }),
    });
  });
}
