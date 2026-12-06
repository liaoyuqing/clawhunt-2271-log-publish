/** 信息流里的一条动态（与后端 posts 表的前端投影对应）。 */
export interface FeedPost {
  id: string;
  content: string;
  images: string[];
  tags: string[];
  createdAt: string;
  pinned: boolean;
}
