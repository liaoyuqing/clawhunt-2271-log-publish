interface FeedPost {
  id: string;
  content: string;
  images: string[];
  tags: string[];
  createdAt: string;
  pinned: boolean;
}

interface IAppOption {
  globalData: {
    feed: FeedPost[];
  };
}
