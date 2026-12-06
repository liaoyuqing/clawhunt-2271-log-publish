import { describe, expect, it, vi } from 'vitest';
import { pickImages, planPick } from '../miniprogram/core/picker';
import type { ChooseMediaLike, ChooseMediaOption } from '../miniprogram/core/picker';
import { COPY, MAX_IMAGES } from '../miniprogram/core/constants';

/** 只实现 chooseMedia 的 wx 替身，记录每次调用拿到的参数。 */
function makeWx(pool: string[]): { wx: ChooseMediaLike; calls: ChooseMediaOption[] } {
  const calls: ChooseMediaOption[] = [];
  const wxLike: ChooseMediaLike = {
    chooseMedia: (option) => {
      calls.push(option);
      option.success({ tempFiles: pool.slice(0, option.count).map((p) => ({ tempFilePath: p })) });
    },
  };
  return { wx: wxLike, calls };
}

const POOL = Array.from({ length: 12 }, (_, i) => '/tmp/pick-' + (i + 1) + '.jpg');

describe('选图上限（AC1）', () => {
  it('已选 9 张时不再调起相册，直接提示上限', async () => {
    const { wx, calls } = makeWx(POOL);
    const outcome = await pickImages(wx, 9);
    expect(calls).toHaveLength(0);
    expect(outcome.blocked).toBe(true);
    expect(outcome.paths).toEqual([]);
    expect(outcome.message).toBe('最多只能上传 9 张图片');
  });

  it('mock wx.chooseMedia 选第 10 张：相册只拿到 0 个名额，第二张被拦下', async () => {
    const { wx, calls } = makeWx(POOL);
    const first = await pickImages(wx, 0);
    expect(calls[0].count).toBe(9);
    expect(first.paths).toHaveLength(9);

    const tenth = await pickImages(wx, first.paths.length);
    expect(calls).toHaveLength(1);
    expect(tenth.blocked).toBe(true);
    expect(tenth.message).toBe(COPY.imageLimit);
    expect(first.paths.length + tenth.paths.length).toBe(MAX_IMAGES);
  });

  it('剩余 2 个名额时只向相册要 2 张', async () => {
    const { wx, calls } = makeWx(POOL);
    const outcome = await pickImages(wx, 7);
    expect(calls[0].count).toBe(2);
    expect(outcome.paths).toHaveLength(2);
    expect(outcome.blocked).toBe(false);
  });

  it('调用参数固定为图片、压缩态、相册与相机', async () => {
    const { wx, calls } = makeWx(POOL);
    await pickImages(wx, 0);
    expect(calls[0].mediaType).toEqual(['image']);
    expect(calls[0].sizeType).toEqual(['compressed']);
    expect(calls[0].sourceType).toEqual(['album', 'camera']);
  });

  it('用户取消相册时返回空路径且不提示', async () => {
    const wxLike: ChooseMediaLike = { chooseMedia: (option) => option.fail({ errMsg: 'cancel' }) };
    const outcome = await pickImages(wxLike, 0);
    expect(outcome.paths).toEqual([]);
    expect(outcome.blocked).toBe(false);
    expect(outcome.message).toBe('');
  });

  it('planPick 在已满、未满、超选三种输入下都返回正整数名额', () => {
    expect(planPick(9)).toEqual({ count: 0, blocked: true, message: COPY.imageLimit });
    expect(planPick(0).count).toBe(9);
    expect(planPick(8).count).toBe(1);
    expect(planPick(99).count).toBe(0);
    expect(vi.isMockFunction(planPick)).toBe(false);
  });
});
