import { describe, expect, it } from 'vitest';
import { addFiles, afterCompress, createIdFactory, needsCompress } from '../miniprogram/core/queue-core';
import { MAX_IMAGE_BYTES } from '../miniprogram/core/constants';

describe('压缩后复测（AC1/体积）', () => {
  it('超限才需要压，恰好 5MB 不压', () => {
    expect(needsCompress(MAX_IMAGE_BYTES)).toBe(false);
    expect(needsCompress(MAX_IMAGE_BYTES + 1)).toBe(true);
  });

  it('压完仍 9MB 判为不达标，压到 4MB 才算达标', () => {
    expect(afterCompress(9 * 1024 * 1024)).toEqual({ ok: false, size: 9 * 1024 * 1024 });
    expect(afterCompress(4 * 1024 * 1024).ok).toBe(true);
  });

  it('压完仍超限的图不进队列，只记 oversize', () => {
    const result = addFiles([], [{ path: 'wxfile://tmp/still-big.jpg', size: 9 * 1024 * 1024 }], createIdFactory('t3'));
    expect(result.items).toHaveLength(0);
    expect(result.rejected).toEqual([{ reason: 'oversize', path: 'wxfile://tmp/still-big.jpg' }]);
  });
});
