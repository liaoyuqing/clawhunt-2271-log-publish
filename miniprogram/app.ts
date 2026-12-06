import { seedFeed } from './mock/feed';

App<IAppOption>({
  globalData: {
    feed: seedFeed(),
  },
});
