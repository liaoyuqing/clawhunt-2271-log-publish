import type { FeedPost } from '../../typings/model';

Page({
  data: {
    posts: [] as FeedPost[],
    latestId: '',
  },

  onShow() {
    const app = getApp<IAppOption>();
    const posts = app.globalData.feed || [];
    this.setData({ posts: posts.slice(), latestId: posts.length > 0 ? posts[0].id : '' });
  },

  onCompose() {
    wx.navigateTo({ url: '/pages/log/publish/index' });
  },

  onOpenDebug() {
    wx.navigateTo({ url: '/pages/debug/scenarios/index' });
  },
});
