import { UploadQueue } from '../../../core/upload-queue';
import type { QueueSnapshot } from '../../../core/upload-queue';
import { clampText } from '../../../core/text';
import { TAG_OPTIONS, toggleTag } from '../../../core/tags';
import type { TagOption } from '../../../core/tags';
import { evaluateGate } from '../../../core/gate';
import { mapPublishError, readPublishSuccess } from '../../../core/error-map';
import { createDraftSnapshot, isDirty, shouldConfirmLeave } from '../../../core/leave-guard';
import { COPY, MAX_IMAGES } from '../../../core/constants';
import { pickImages } from '../../../core/picker';
import type { ChooseMediaLike } from '../../../core/picker';
import { fetchActivities, readScenario, requestReviewSubscribe, submitPost } from '../../../services/publish-api';
import type { Scenario } from '../../../services/publish-api';
import { toFault } from '../../../services/api-error';
import { createQueueDeps } from '../../../services/upload-deps';
import { pickDemoMedia, readDemoFlags } from '../../../services/demo';

interface ActivityRow {
  id: string;
  title: string;
  checkinAt: string;
}

interface TagView extends TagOption {
  selected: boolean;
}

const SCENARIO_LABEL: Record<Scenario, string> = {
  published: '发布即展示',
  pending_review: '发布后待审核',
  contact: '422 联系方式拦截',
  rate_limit: '429 次数超限',
};

function formatNow(): string {
  const d = new Date();
  const pad = (n: number) => (n < 10 ? '0' + n : '' + n);
  return (
    d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes())
  );
}

function summaryOf(snapshot: QueueSnapshot): string {
  if (snapshot.items.length === 0) {
    return '最多 9 张，单张不超过 5MB';
  }
  if (snapshot.failedCount > 0) {
    return '有 ' + snapshot.failedCount + ' 张上传失败，点击图片可单独重试';
  }
  if (snapshot.uploadingCount > 0) {
    return '正在上传，完成 ' + (snapshot.items.length - snapshot.uploadingCount) + '/' + snapshot.items.length;
  }
  return '全部 ' + snapshot.items.length + ' 张已上传完成';
}

Page({
  data: {
    text: '',
    charCount: 0,
    placeholder: COPY.placeholder,
    images: [] as QueueSnapshot['items'],
    imageCount: 0,
    summaryText: '最多 9 张，单张不超过 5MB',
    allUploaded: false,
    uploadingCount: 0,
    failedCount: 0,
    canPublish: false,
    gateHint: '填写内容后可发布',
    publishing: false,
    tags: [] as string[],
    tagOptions: TAG_OPTIONS.map((item) => ({ ...item, selected: false })) as TagView[],
    activities: [] as ActivityRow[],
    activityId: '',
    inlineError: '',
    notice: '',
    showLeaveConfirm: false,
    scenario: 'published' as Scenario,
    scenarioLabel: SCENARIO_LABEL.published,
    statusBarHeight: 20,
  },

  queue: null as UploadQueue | null,
  unsubscribe: null as (() => void) | null,
  published: false,

  onLoad() {
    const info = wx.getWindowInfo();
    this.setData({ statusBarHeight: info.statusBarHeight || 20 });
    const queue = new UploadQueue(createQueueDeps());
    this.queue = queue;
    this.unsubscribe = queue.subscribe((snapshot) => this.applySnapshot(snapshot));
    const scenario = readScenario();
    this.setData({ scenario, scenarioLabel: SCENARIO_LABEL[scenario] });
    fetchActivities()
      .then((rows) => this.setData({ activities: rows }))
      .catch(() => this.setData({ activities: [] }));
  },

  onUnload() {
    if (this.unsubscribe) {
      this.unsubscribe();
      this.unsubscribe = null;
    }
  },

  /** 队列快照是唯一真相源：图片列表、上传状态与发布门禁都从这里重算。 */
  applySnapshot(snapshot: QueueSnapshot) {
    const gate = evaluateGate({
      text: this.data.text,
      imageCount: snapshot.items.length,
      uploadingCount: snapshot.uploadingCount,
      failedCount: snapshot.failedCount,
      allUploaded: snapshot.allUploaded,
      tagCount: this.data.tags.length,
      publishing: this.data.publishing,
    });
    this.setData({
      images: snapshot.items,
      imageCount: snapshot.items.length,
      summaryText: summaryOf(snapshot),
      allUploaded: snapshot.allUploaded,
      uploadingCount: snapshot.uploadingCount,
      failedCount: snapshot.failedCount,
      canPublish: gate.enabled,
      gateHint: gate.enabled ? '可以发布' : gateHintOf(gate.reasons),
    });
  },

  refreshGate() {
    if (this.queue) {
      this.applySnapshot(this.queue.snapshot());
    }
    this.syncUnloadGuard();
  },

  /**
   * 除页面内"返回"按钮外，也守住导航栏返回与手势返回：
   * 有未发布内容时开启系统级离开确认，内容清空或已发布后关闭。
   */
  syncUnloadGuard() {
    const dirty = isDirty(
      createDraftSnapshot({
        text: this.data.text,
        imageCount: this.data.imageCount,
        tagCount: this.data.tags.length,
        activityId: this.data.activityId,
      })
    );
    if (dirty && !this.published) {
      wx.enableAlertBeforeUnload({ message: COPY.leaveConfirm });
      return;
    }
    wx.disableAlertBeforeUnload();
  },

  onTextChange(e: WechatMiniprogram.CustomEvent<{ value: string }>) {
    const result = clampText(e.detail.value);
    this.setData({ text: result.value, charCount: result.length, inlineError: '' });
    this.refreshGate();
  },

  /** 选图：wx.chooseMedia 仅图片、压缩态，名额按剩余位置给；队列二次校验上限与体积。 */
  onChooseImages() {
    const queue = this.queue;
    if (!queue) {
      return;
    }
    const room = MAX_IMAGES - queue.count;
    if (room <= 0) {
      this.setData({ notice: COPY.imageLimit });
      this.showToast(COPY.imageLimit);
      return;
    }
    const demo = readDemoFlags();
    if (demo.fakePick) {
      // 模拟器没有相册，取证开关打开时用本地图片代替 wx.chooseMedia 的返回。
      pickDemoMedia(room, demo.overshoot, demo.pickCount).then((paths) => this.acceptPaths(paths));
      return;
    }
    // wx.chooseMedia 的签名比队列需要的最小接口更宽，这里按注入端口收窄一次。
    const chooser = wx as unknown as ChooseMediaLike;
    pickImages(chooser, queue.count).then((outcome) => {
      if (outcome.blocked) {
        this.setData({ notice: outcome.message });
        this.showToast(outcome.message);
        return;
      }
      this.acceptPaths(outcome.paths);
    });
  },

  /** 选图结果统一入口：先过队列（上限、体积、压缩），再串行上传。 */
  acceptPaths(paths: string[]) {
    const queue = this.queue;
    if (!queue || paths.length === 0) {
      return;
    }
    queue.addFiles(paths).then((added) => {
      if (added.message) {
        // 上限与体积的提示既弹 toast，也留在页面上，避免提示一闪而过。
        this.setData({ notice: added.message });
        this.showToast(added.message);
      } else {
        this.setData({ notice: '' });
      }
      if (added.addedIds.length === 0) {
        return;
      }
      queue.uploadAll(added.addedIds).then(() => this.notifyUploadEnd(added.addedIds));
    });
  },

  notifyUploadEnd(ids: string[]) {
    const queue = this.queue;
    if (!queue) {
      return;
    }
    const failed = ids.filter((id) => {
      const item = queue.find(id);
      return item ? item.status === 'failed' : false;
    });
    if (failed.length > 0) {
      this.showToast(COPY.uploadFailed);
    }
  },

  onRetry(e: WechatMiniprogram.BaseEvent) {
    if (this.queue) {
      this.queue.retry(e.currentTarget.dataset.id as string);
    }
  },

  onRemoveImage(e: WechatMiniprogram.BaseEvent) {
    if (this.queue) {
      this.queue.remove(e.currentTarget.dataset.id as string);
      this.setData({ notice: '' });
    }
  },

  onMoveLeft(e: WechatMiniprogram.BaseEvent) {
    if (this.queue) {
      this.queue.moveLeft(e.currentTarget.dataset.id as string);
    }
  },

  onMoveRight(e: WechatMiniprogram.BaseEvent) {
    if (this.queue) {
      this.queue.moveRight(e.currentTarget.dataset.id as string);
    }
  },

  onToggleTag(e: WechatMiniprogram.BaseEvent) {
    const value = e.currentTarget.dataset.value as string;
    const result = toggleTag(this.data.tags, value);
    if (!result.changed) {
      this.showToast(result.error);
      return;
    }
    this.setData({
      tags: result.tags,
      tagOptions: TAG_OPTIONS.map((item) => ({ ...item, selected: result.tags.indexOf(item.value) >= 0 })),
    });
    this.refreshGate();
  },

  onPickActivity(e: WechatMiniprogram.BaseEvent) {
    const id = e.currentTarget.dataset.id as string;
    this.setData({ activityId: this.data.activityId === id ? '' : id });
  },

  showToast(text: string) {
    wx.showToast({ title: text, icon: 'none', duration: 2000 });
  },

  /** 发布：门禁不过不发；成功按 published / pending_review 分流，失败按错误码映射文案位置。 */
  async onPublish() {
    const queue = this.queue;
    if (!queue) {
      return;
    }
    const snapshot = queue.snapshot();
    const gate = evaluateGate({
      text: this.data.text,
      imageCount: snapshot.items.length,
      uploadingCount: snapshot.uploadingCount,
      failedCount: snapshot.failedCount,
      allUploaded: snapshot.allUploaded,
      tagCount: this.data.tags.length,
      publishing: false,
    });
    if (!gate.enabled) {
      if (gate.reasons.indexOf('text_invalid') >= 0) {
        this.setData({ inlineError: this.data.text.length === 0 ? COPY.textRequired : COPY.textTooLong });
      } else if (gate.reasons.indexOf('images_pending') >= 0 || gate.reasons.indexOf('images_failed') >= 0) {
        this.showToast('请等待图片上传完成');
      }
      return;
    }

    this.setData({ publishing: true, inlineError: '', notice: '' });
    this.refreshGate();
    try {
      const result = await submitPost({
        content: this.data.text,
        images: snapshot.items.map((item) => item.localPath),
        tags: this.data.tags,
        activityId: this.data.activityId,
      });
      const success = readPublishSuccess(result);
      this.markPublished();
      if (success.status === 'pending_review') {
        // 待审核：留在编辑页，页头常驻提示，toast 只是即时反馈。
        this.setData({ notice: success.pendingNotice });
        this.showToast(success.pendingNotice);
        this.askSubscribe();
        return;
      }
      this.publishToFeed(success.postId);
      this.askSubscribe();
      wx.navigateBack({ delta: 1 });
    } catch (err) {
      const state = mapPublishError(toFault(err));
      if (state.placement === 'inline') {
        this.setData({ inlineError: state.message, notice: '' });
        wx.pageScrollTo({ scrollTop: 0, duration: 200 });
      } else if (state.placement === 'toast') {
        // toast 会消失，同时在页头留一条提示条，用户回看也还能看到失败原因。
        this.setData({ inlineError: '', notice: state.message });
        this.showToast(state.message);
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
      id: postId,
      content: this.data.text,
      images: this.data.images.map((item) => item.localPath),
      tags: this.data.tags.map((value) => {
        const found = TAG_OPTIONS.find((item) => item.value === value);
        return found ? found.label : value;
      }),
      createdAt: formatNow(),
      pinned: true,
    };
    const rest = (app.globalData.feed || [])
      .filter((item) => item.id !== postId)
      .map((item) => ({ ...item, pinned: false }));
    app.globalData.feed = [post].concat(rest);
  },

  /** 订阅消息授权：审核结果通知由另单实现，这里只留调用点。 */
  askSubscribe() {
    requestReviewSubscribe().catch(() => false);
  },

  onBack() {
    const decision = shouldConfirmLeave({
      draft: createDraftSnapshot({
        text: this.data.text,
        imageCount: this.data.imageCount,
        tagCount: this.data.tags.length,
        activityId: this.data.activityId,
      }),
      published: this.published,
      submitting: this.data.publishing,
    });
    if (!decision.confirm) {
      wx.navigateBack({ delta: 1 });
      return;
    }
    // 用页面内浮层而不是 wx.showModal：样式与"放弃编辑？"文案完全可控，
    // 也能在开发者工具里被自动化点掉，方便录制离开确认的完整流程。
    this.setData({ showLeaveConfirm: true });
  },

  /** 浮层本身吞掉点击，避免点到卡片就关掉弹窗。 */
  noop() {},

  onLeaveCancel() {
    this.setData({ showLeaveConfirm: false });
  },

  onLeaveConfirm() {
    this.setData({ showLeaveConfirm: false });
    this.published = true;
    wx.disableAlertBeforeUnload();
    wx.navigateBack({ delta: 1 });
  },
});

function gateHintOf(reasons: string[]): string {
  if (reasons.indexOf('images_uploading') >= 0 || reasons.indexOf('images_pending') >= 0) {
    return '图片上传中，全部完成后才可发布';
  }
  if (reasons.indexOf('images_failed') >= 0) {
    return '有图片上传失败，请重试或删除';
  }
  if (reasons.indexOf('text_invalid') >= 0) {
    return '请填写 1-1000 字的内容';
  }
  if (reasons.indexOf('publishing') >= 0) {
    return '正在发布…';
  }
  return '可以发布';
}