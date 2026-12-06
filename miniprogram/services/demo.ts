/**
 * 取证/演示开关。
 *
 * 开发者工具的模拟器里没法真的打开相册，所以把"选图"这一层的返回做成可注入的：
 * 打开 fakePick 后，选图不再调 wx.chooseMedia，而是直接取 assets/demo 下的本地图片。
 * 这些开关只影响演示，发布门禁、上限校验、上传队列全部还是走同一套业务代码。
 */
export const DEMO_KEYS = {
  fakePick: 'mini.posts.demo.fakePick',
  overshoot: 'mini.posts.demo.overshoot',
  failOnce: 'mini.posts.demo.failOnce',
  slowMs: 'mini.posts.demo.slowMs',
  pickCount: 'mini.posts.demo.pickCount',
} as const;

export interface DemoFlags {
  fakePick: boolean;
  overshoot: boolean;
  failOnce: boolean;
  slowMs: number;
  pickCount: number;
}

export function readDemoFlags(): DemoFlags {
  const slow = wx.getStorageSync(DEMO_KEYS.slowMs);
  const pick = wx.getStorageSync(DEMO_KEYS.pickCount);
  return {
    fakePick: wx.getStorageSync(DEMO_KEYS.fakePick) === true,
    overshoot: wx.getStorageSync(DEMO_KEYS.overshoot) === true,
    failOnce: wx.getStorageSync(DEMO_KEYS.failOnce) === true,
    slowMs: typeof slow === 'number' && slow > 0 ? slow : 0,
    pickCount: typeof pick === 'number' && pick > 0 ? pick : 0,
  };
}

export function writeDemoFlags(patch: Partial<DemoFlags>): DemoFlags {
  if (typeof patch.fakePick === 'boolean') {
    wx.setStorageSync(DEMO_KEYS.fakePick, patch.fakePick);
  }
  if (typeof patch.overshoot === 'boolean') {
    wx.setStorageSync(DEMO_KEYS.overshoot, patch.overshoot);
  }
  if (typeof patch.failOnce === 'boolean') {
    wx.setStorageSync(DEMO_KEYS.failOnce, patch.failOnce);
  }
  if (typeof patch.slowMs === 'number') {
    wx.setStorageSync(DEMO_KEYS.slowMs, patch.slowMs);
  }
  if (typeof patch.pickCount === 'number') {
    wx.setStorageSync(DEMO_KEYS.pickCount, patch.pickCount);
  }
  return readDemoFlags();
}

export function clearDemoFlags(): void {
  Object.keys(DEMO_KEYS).forEach((key) => wx.removeStorageSync(key));
}

/** assets/demo 下的十张纯色图，够覆盖"九张满员 + 第十张被拦"的演示。 */
export const DEMO_ASSETS = [
  '/assets/demo/01.png',
  '/assets/demo/02.png',
  '/assets/demo/03.png',
  '/assets/demo/04.png',
  '/assets/demo/05.png',
  '/assets/demo/06.png',
  '/assets/demo/07.png',
  '/assets/demo/08.png',
  '/assets/demo/09.png',
  '/assets/demo/10.png',
];

/**
 * 模拟一次相册选择：正常返回 room 张；打开 overshoot 时故意多返回一张，
 * 用来复现"相册层没拦住、被队列上限拦下"的分支。
 */
export function pickDemoMedia(room: number, overshoot: boolean, pickCount?: number): Promise<string[]> {
  const planned = pickCount && pickCount > 0 ? Math.min(room, pickCount) : room;
  const want = Math.max(0, Math.min(planned + (overshoot ? 1 : 0), DEMO_ASSETS.length));
  return new Promise((resolve) => {
    setTimeout(() => resolve(DEMO_ASSETS.slice(0, want)), 120);
  });
}