import type { FeedPost } from './model';

declare global {
  interface IAppOption {
    globalData: {
      feed: FeedPost[];
    };
  }
}

export {};
