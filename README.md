# 航海日志发布页（微信小程序）

会员空间平台的「发布航海日志」页面：文字、九图直传、标签多选、关联活动与提交反馈。
微信原生 + TypeScript + TDesign 小程序组件，页面只负责注入与渲染，业务规则全在纯 TS 模块里，
因此选图限额、上传队列、发布门禁、错误映射、离开确认都能用 vitest 直接跑。

## 目录

| 路径 | 作用 |
| --- | --- |
| `miniprogram/pages/log/publish/` | 发布页（wxml/wxss/ts/json），只做事件注入与渲染 |
| `miniprogram/pages/feed/` | 信息流页，发布成功后新动态置顶 |
| `miniprogram/core/queue-core.ts` | 队列纯逻辑（不引用 wx）：入队限额、进度、排序、发布门禁、`tally` |
| `miniprogram/core/upload-queue.ts` | 适配层：串压缩结果、上传凭证、`wx.uploadFile`、单张重试与变更通知 |
| `miniprogram/core/token-broker.ts` | 上传凭证缓存：同一批共用一份，重试只换下一次取用的凭据 |
| `miniprogram/core/publish-controller.ts` | 页面决策：图片摘要、门禁提示语、发布结果分流、离开确认 |
| `miniprogram/core/queue-ports.ts` | 适配层端口类型，测试注入替身用 |
| `miniprogram/core/picker.ts` | 选图名额与 `wx.chooseMedia` 调用参数 |
| `miniprogram/core/gate.ts` | 门禁的对外出口，转出 `queue-core` 的 `evaluateGate` |
| `miniprogram/core/error-map.ts` | 422 / 429 / 网络 / 5xx → 文案与位置 |
| `miniprogram/core/leave-guard.ts` | 未发布内容离开确认 |
| `miniprogram/core/text.ts`、`tags.ts`、`activity.ts` | 字数、标签上限、已签到活动过滤 |
| `miniprogram/services/` | mock 接口、上传依赖注入、演示开关 |
| `tests/` | vitest 用例（10 个文件 61 例） |
| `docs/screenshots/` | 开发者工具模拟器取证截图与录屏 |
| `docs/checks/` | typecheck 与测试的原始日志 |

## 环境

- Node.js 20 以上（本机验证用 26.13.1）
- 微信开发者工具（稳定版，基础库 3.18.x）

## 安装与验证

```
npm install
npm run typecheck   # tsc --noEmit
npm test            # vitest run
npm run build       # 把 tdesign 组件拷进 miniprogram/miniprogram_npm
npm run verify      # typecheck + test + build
```

本机实测输出：

```
$ npm run typecheck
> tsc -p tsconfig.json --noEmit
（无输出，退出码 0）

$ npm test
 Test Files  10 passed (10)
      Tests  61 passed (61)
```

## 用微信开发者工具打开

1. 先 `npm install` 与 `npm run build`，`miniprogram/miniprogram_npm/tdesign-miniprogram` 就绪；
2. 开发者工具「导入项目」选本仓库根目录，`project.config.json` 已把 `miniprogramRoot` 指到 `miniprogram/`，
   并启用 TypeScript 编译插件，不需要再点「构建 npm」；
3. 首页是信息流 `pages/feed/index`，右上角「+ 发布」进入 `pages/log/publish/index`。

> 修改 `.ts` 后如果模拟器还跑旧代码，用「工具 → 清除编译缓存」再重新编译（TS 插件按增量缓存产物）。

## 演示场景与取证开关

模拟器没有真实相册、也连不到后端，所以 `pages/debug/scenarios/index` 提供了两组开关，
存在 `wx.setStorageSync` 里，页面每次 onShow 读取：

- 接口返回场景：`published` / `pending_review` / `contact`(422) / `rate_limit`(429)
- 取证开关：模拟相册、超名额多给一张、首轮上传必失败、慢速上传、每次只选 3 张

这些开关只影响 mock 层，真实接口接入后整段可删。

## 关键行为

- 正文 1–1000 字，按 Unicode 码点计数（emoji 算 1 个字），超限当场截断并回写。
- 图片最多 9 张：已满时不再调起相册，直接提示「最多只能上传 9 张图片」。
- 队列 id 用「盐 + 单调计数」生成，只作渲染与去重用途，不承担唯一性或权限语义。
- 单张超过 5MB 才 `wx.compressImage`，压完重新量体积；仍超 5MB 就提示并跳过该张（压缩器不保证压到阈值以下，所以必须复测）。
- 每张显示进度，失败可点该张单独重试，支持删除与左移/右移；只有全部图片到位（重试成功或删掉失败图）才允许发布。
- 上传链路：`POST /api/mini/posts/upload-token` 拿凭证 → `wx.uploadFile` 直传对象存储；凭证在同一批上传里复用，重试时只作废缓存、不吊销别的图正在用的那份，上传走串行链，同一时刻只有一张在传。
- 图片全部到位、正文合法、标签不超限且未在提交中，发布按钮才可点；失败图不单独拦一道，删掉或重试成功即放行。
- 标签最多 3 个，第 4 个被拒并提示。
- 关联活动来自「我报名且已签到」的活动列表。
- `published` 回信息流并把新动态置顶；`pending_review` 提示「已提交，审核通过后展示」；
  `422 CONTACT_NOT_ALLOWED` 在文本框下方出红字，其它 422/400 校验原因按后端 `message` 出红字、不会被误当成联系方式；`429` 提示「今天发布次数已达上限」。
- 有未发布内容时点返回，弹出页内确认浮层「放弃编辑？」。
- 发布成功后调用订阅消息授权（预留调用点，审核结果通知由另一张单实现）。

## 证据

`docs/screenshots/` 下每张图对应一条验收：

| 文件 | 内容 |
| --- | --- |
| `ac1-image-limit-10th.jpg` | 已满 9 张后再点选图，页头提示上限 |
| `ac2-uploading-gate.jpg` | 图片上传中，发布按钮禁用并给出原因 |
| `ac3-422-contact.jpg` | 422 CONTACT_NOT_ALLOWED，文本框下方红字 |
| `ac3-429-ratelimit.jpg` | 429 次数上限提示 |
| `ac4-leave-confirm.jpg` / `ac4-leave-confirm.mp4` | 未发布内容点返回的确认浮层与整段录屏 |
| `ac4-frame-05-left.jpg` | 点「放弃」后回到信息流，未发布内容没有落库 |
| `ac5-upload-failed.jpg` / `ac5-retry-success.jpg` | 三张上传失败 → 单张重试后变「已上传」 |
| `ac6-publish-published.jpg` | 发布成功回到信息流并置顶 |
| `ac6-publish-pending-review.jpg` | 待审核提示 |

录屏由开发者工具里连续 6 次模拟器截图按操作顺序合成为 mp4，覆盖「空白页 → 输入 35 字 → 点返回弹层 → 点继续编辑内容仍在 → 再点返回 → 点放弃回到信息流」。

## 许可

仅用于本次交付验收。
