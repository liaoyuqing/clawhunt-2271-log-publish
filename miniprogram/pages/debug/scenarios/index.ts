import { SCENARIO_KEY, readScenario } from '../../../services/publish-api';
import type { Scenario } from '../../../services/publish-api';
import { DEMO_KEYS, clearDemoFlags, readDemoFlags, writeDemoFlags } from '../../../services/demo';
import type { DemoFlags } from '../../../services/demo';

interface ScenarioRow {
  value: Scenario;
  label: string;
  desc: string;
  active: boolean;
}

interface SwitchRow {
  key: keyof DemoFlags;
  label: string;
  desc: string;
  on: boolean;
  numeric: boolean;
}

const ROWS: Array<{ value: Scenario; label: string; desc: string }> = [
  { value: 'published', label: '发布即展示', desc: 'POST /api/mini/posts 返回 published' },
  { value: 'pending_review', label: '待审核', desc: '返回 pending_review，提示已提交' },
  { value: 'contact', label: '422 联系方式拦截', desc: '返回 422 CONTACT_NOT_ALLOWED' },
  { value: 'rate_limit', label: '429 次数超限', desc: '返回 429，今日次数达上限' },
];

Page({
  data: {
    rows: [] as ScenarioRow[],
    current: 'published' as Scenario,
    switches: [] as SwitchRow[],
  },

  onShow() {
    this.refresh();
  },

  refresh() {
    const current = readScenario();
    const flags = readDemoFlags();
    this.setData({
      current,
      rows: ROWS.map((row) => ({ ...row, active: row.value === current })),
      switches: [
        {
          key: 'fakePick',
          label: '模拟相册',
          desc: '选图直接取本地示例图，替代 wx.chooseMedia',
          on: flags.fakePick,
          numeric: false,
        },
        {
          key: 'overshoot',
          label: '相册多给一张',
          desc: '模拟相册返回超名额，用于复现第 10 张被拦',
          on: flags.overshoot,
          numeric: false,
        },
        {
          key: 'failOnce',
          label: '每张首轮失败',
          desc: '首次上传失败，点图片重试成功',
          on: flags.failOnce,
          numeric: false,
        },
        {
          key: 'slowMs',
          label: '慢速上传',
          desc: '每段进度额外延迟 900ms，便于截到上传中',
          on: flags.slowMs > 0,
          numeric: true,
        },
        {
          key: 'pickCount',
          label: '每次选 3 张',
          desc: '把模拟相册一次返回的张数压到 3 张',
          on: flags.pickCount > 0,
          numeric: true,
        },
      ],
    });
  },

  onPick(e: WechatMiniprogram.BaseEvent) {
    const value = e.currentTarget.dataset.value as Scenario;
    wx.setStorageSync(SCENARIO_KEY, value);
    this.refresh();
    wx.showToast({ title: '已切换：' + value, icon: 'none' });
  },

  onToggle(e: WechatMiniprogram.BaseEvent) {
    const key = e.currentTarget.dataset.key as keyof DemoFlags;
    const flags = readDemoFlags();
    if (key === 'slowMs') {
      writeDemoFlags({ slowMs: flags.slowMs > 0 ? 0 : 900 });
    } else if (key === 'pickCount') {
      writeDemoFlags({ pickCount: flags.pickCount > 0 ? 0 : 3 });
    } else if (key === 'fakePick') {
      writeDemoFlags({ fakePick: !flags.fakePick });
    } else if (key === 'overshoot') {
      writeDemoFlags({ overshoot: !flags.overshoot });
    } else {
      writeDemoFlags({ failOnce: !flags.failOnce });
    }
    this.refresh();
  },

  onReset() {
    wx.setStorageSync(SCENARIO_KEY, 'published');
    clearDemoFlags();
    Object.keys(DEMO_KEYS).forEach((key) => wx.removeStorageSync(key));
    this.refresh();
    wx.showToast({ title: '已恢复默认', icon: 'none' });
  },
});