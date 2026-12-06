import { UploadQueue } from '../../../core/upload-queue';
import type { Item } from '../../../core/queue-core';
import { canPublish, needsUnloadGuard, onLeaveRequest, onPublishResult, viewOf } from '../../../core/publish-controller';
import { clampText } from '../../../core/text';
import { TAG_OPTIONS, toggleTag } from '../../../core/tags';
import { COPY, MAX_IMAGES } from '../../../core/constants';
import { pickImages } from '../../../core/picker';
import type { ChooseMediaLike } from '../../../core/picker';
import { fetchActivities, readScenario, requestReviewSubscribe, submitPost } from '../../../services/publish-api';
import type { Scenario } from '../../../services/publish-api';
import { toFault } from '../../../services/api-error';
import { createQueueDeps } from '../../../services/upload-deps';
import { pickDemoMedia, readDemoFlags } from '../../../services/demo';

interface ActivityRow { id: string; title: string; checkinAt: string }
const LABEL: Record<Scenario, string> = { published: '发布即展示', pending_review: '发布后待审核', contact: '422 联系方式拦截', rate_limit: '429 次数超限' };

function now(): string {
  const d = new Date();
  const p = (n: number) => (n < 10 ? '0' + n : '' + n);
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
}

Page({
  data: {
    text: '', charCount: 0, placeholder: COPY.placeholder,
    images: [] as Item[], imageCount: 0, summaryText: '最多 9 张，单张不超过 5MB',
    allUploaded: false, uploadingCount: 0, failedCount: 0, canPublish: false,
    gateHint: '填写内容后可发布', publishing: false,
    tags: [] as string[], tagOptions: TAG_OPTIONS.map((it) => ({ ...it, selected: false })),
    activities: [] as ActivityRow[], activityId: '', inlineError: '', notice: '',
    showLeaveConfirm: false, scenario: 'published' as Scenario, scenarioLabel: LABEL.published,
    statusBarHeight: 20,
  },

  queue: null as UploadQueue | null,
  published: false,

  onLoad() {
    this.setData({ statusBarHeight: wx.getWindowInfo().statusBarHeight || 20 });
    const queue = new UploadQueue(createQueueDeps());
    queue.onChange = (items) => this.applySnapshot(items);
    this.queue = queue;
    const scenario = readScenario();
    this.setData({ scenario, scenarioLabel: LABEL[scenario] });
    fetchActivities().then((rows) => this.setData({ activities: rows }));
  },

  onUnload() { if (this.queue) this.queue.onChange = null },

  /** 队列是唯一真相源：要刷新的字段由 controller 算好，页面只落盘。 */
  applySnapshot(items: Item[]) {
    this.setData(viewOf({ text: this.data.text, items, tagCount: this.data.tags.length, publishing: this.data.publishing }));
  },

  refreshGate() {
    if (this.queue) this.applySnapshot(this.queue.list());
    if (needsUnloadGuard(this.leaveState())) wx.enableAlertBeforeUnload({ message: COPY.leaveConfirm });
    else wx.disableAlertBeforeUnload();
  },

  /** 离开判据用的状态快照，浮层与系统拦截共用。 */
  leaveState() {
    return { text: this.data.text, imageCount: this.data.imageCount, tagCount: this.data.tags.length, activityId: this.data.activityId, published: this.published, submitting: this.data.publishing };
  },

  onTextChange(e: WechatMiniprogram.CustomEvent<{ value: string }>) {
    const result = clampText(e.detail.value);
    this.setData({ text: result.value, charCount: result.length, inlineError: '' });
    this.refreshGate();
  },

  /** 提示既弹 toast 也留在页头，避免一闪而过。 */
  warn(message: string) {
    this.setData({ notice: message });
    wx.showToast({ title: message, icon: 'none', duration: 2000 });
  },

  /** 选图：满 9 张直接提示，否则按剩余名额向相册要图。 */
  onChooseImages() {
    const queue = this.queue;
    if (!queue) return;
    const room = MAX_IMAGES - queue.count;
    if (room <= 0) return this.warn(COPY.imageLimit);
    const demo = readDemoFlags();
    if (demo.fakePick) return pickDemoMedia(room, demo.overshoot, demo.pickCount).then((paths) => this.acceptPaths(paths));
    // wx.chooseMedia 的签名比队列需要的最小接口更宽，这里按注入端口收窄一次。
    pickImages(wx as unknown as ChooseMediaLike, queue.count).then((outcome) => {
      if (outcome.blocked) this.warn(outcome.message);
      else this.acceptPaths(outcome.paths);
    });
  },

  /** 选图结果统一入口：先过队列（上限、体积、压缩），再串行上传。 */
  acceptPaths(paths: string[]) {
    const queue = this.queue;
    if (!queue || paths.length === 0) return;
    queue.addFiles(paths).then((added) => { if (added.message) this.warn(added.message) });
  },

  onRetry(e: WechatMiniprogram.BaseEvent) {
    if (!this.queue) return;
    this.queue.retry(e.currentTarget.dataset.id as string).then(() => this.checkRetryNotice());
  },

  /** 适配层把失败原因写在 notice 上，页面只负责显示。 */
  checkRetryNotice() { const notice = this.queue ? this.queue.notice : ''; if (notice) this.warn(notice) },

  onRemoveImage(e: WechatMiniprogram.BaseEvent) {
    if (this.queue) { this.queue.remove(e.currentTarget.dataset.id as string); this.setData({ notice: '' }); }
  },

  onMoveLeft(e: WechatMiniprogram.BaseEvent) { if (this.queue) this.queue.moveLeft(e.currentTarget.dataset.id as string) },
  onMoveRight(e: WechatMiniprogram.BaseEvent) { if (this.queue) this.queue.moveRight(e.currentTarget.dataset.id as string) },

  onToggleTag(e: WechatMiniprogram.BaseEvent) {
    const result = toggleTag(this.data.tags, e.currentTarget.dataset.value as string);
    if (!result.changed) return this.warn(result.error);
    this.setData({ tags: result.tags, tagOptions: TAG_OPTIONS.map((it) => ({ ...it, selected: result.tags.indexOf(it.value) >= 0 })) });
    this.refreshGate();
  },

  onPickActivity(e: WechatMiniprogram.BaseEvent) {
    const id = e.currentTarget.dataset.id as string;
    this.setData({ activityId: this.data.activityId === id ? '' : id });
  },

  /** 发布：门禁与结果分流都在 controller，页面只按 to 决定渲染到哪一块。 */
  async onPublish() {
    const queue = this.queue;
    if (!queue) return;
    const items = queue.list();
    const gate = canPublish({ text: this.data.text, items, tagCount: this.data.tags.length, publishing: false });
    if (!gate.enabled) return this.warn(gate.hint);
    this.setData({ publishing: true, inlineError: '', notice: '' });
    this.refreshGate();
    try {
      const result = await submitPost({ content: this.data.text, images: items.map((it) => it.path), tags: this.data.tags, activityId: this.data.activityId });
      const decision = onPublishResult({ ok: true, status: result.status });
      this.markPublished();
      this.askSubscribe();
      if (decision.to === 'pending') {
        // 待审核：留在编辑页，页头常驻提示，toast 只是即时反馈。
        this.setData({ notice: decision.message });
        wx.showToast({ title: decision.message, icon: 'none', duration: 2000 });
        return;
      }
      this.publishToFeed(result.id || '');
      wx.navigateBack({ delta: 1 });
    } catch (err) {
      const fault = toFault(err);
      const decision = onPublishResult({ ok: false, statusCode: fault.statusCode, code: fault.code, message: fault.message });
      if (decision.to === 'inline') {
        this.setData({ inlineError: decision.message, notice: '' });
        wx.pageScrollTo({ scrollTop: 0, duration: 200 });
      } else {
        // toast 会消失，同时在页头留一条提示条，用户回看也还能看到失败原因。
        this.setData({ inlineError: '', notice: decision.message });
        wx.showToast({ title: decision.message, icon: 'none', duration: 2000 });
      }
    } finally {
      this.setData({ publishing: false });
      this.refreshGate();
    }
  },

  markPublished() {
    this.published = true;
    this.setData({ activityId: '' });
    wx.disableAlertBeforeUnload();
  },

  /** 新动态置顶写回信息流：信息流页 onShow 读全局数据重排。 */
  publishToFeed(postId: string) {
    const app = getApp<IAppOption>();
    const post = {
      id: postId, content: this.data.text, images: this.data.images.map((it) => it.path),
      tags: this.data.tags.map((v) => (TAG_OPTIONS.find((it) => it.value === v) || { label: v }).label),
      createdAt: now(), pinned: true,
    };
    const rest = (app.globalData.feed || []).filter((it) => it.id !== postId).map((it) => ({ ...it, pinned: false }));
    app.globalData.feed = [post].concat(rest);
  },

  /** 订阅消息授权：审核结果通知由另单实现，这里只留调用点。 */
  askSubscribe() { requestReviewSubscribe().catch(() => false) },

  onBack() {
    if (!onLeaveRequest(this.leaveState()).confirm) return wx.navigateBack({ delta: 1 });
    // 用页面内浮层而不是 wx.showModal：样式与文案可控，也能被自动化点掉，方便录制流程。
    this.setData({ showLeaveConfirm: true });
  },

  /** 浮层本身吞掉点击，避免点到卡片就关掉弹窗。 */
  noop() {},
  onLeaveCancel() { this.setData({ showLeaveConfirm: false }) },
  onLeaveConfirm() {
    this.setData({ showLeaveConfirm: false });
    this.published = true;
    wx.disableAlertBeforeUnload();
    wx.navigateBack({ delta: 1 });
  },
});
