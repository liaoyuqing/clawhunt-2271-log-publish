import type { FeedPost } from '../typings/model';

/** 信息流初始数据（虚构测试数据，不含任何真实企业或个人信息）。 */
export function seedFeed(): FeedPost[] {
  return [
    {
      id: 'post-seed-1',
      content: '本周的产业对接沙龙聊了三条供应链协同的路子，整理成笔记发在知识库里了。',
      images: [],
      tags: ['资源对接'],
      createdAt: '2026-12-04 18:20',
      pinned: false,
    },
    {
      id: 'post-seed-2',
      content: '新会员报到：做精密零部件的小团队，正在找华东区的仓储伙伴。',
      images: [],
      tags: ['新人报到'],
      createdAt: '2026-12-03 09:05',
      pinned: false,
    },
  ];
}