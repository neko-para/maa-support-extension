# Types — 产品定义

> ⚠️ 本文档由 AI 生成，主要用于辅助 AI 理解项目。内容可能与实际代码不同步，请注意甄别。

## 包标识

- **npm 包名**: `@nekosu/maa-types`
- **类型**: 共享类型和协议定义

## 目标用户

- `@mse/extension` — 插件 host 端
- `@mse/webview` — 插件 webview 端
- `@nekosu/maa-server` — server 端
- `@nekosu/maa-server-proto` — 协议定义端

## 核心能力

### 1. Webview IPC 协议类型

定义四个 webview panel 的双向通信协议：

| Panel   | 类型文件                 |
| ------- | ------------------------ |
| Control | `src/webview/control.ts` |
| Crop    | `src/webview/crop.ts`    |
| Launch  | `src/webview/launch.ts`  |
| Task    | `src/webview/task.ts`    |

每个协议定义：

- `{Panel}HostState` — Host 推送的状态数据
- `{Panel}HostToWeb` — Host → Webview 消息
- `{Panel}WebToHost` — Webview → Host 消息

Control 协议通过 `ControlHostState.saveDraw` 同步识别绘图落盘状态、`ControlHostState.saveOnError` 同步失败现场截图落盘状态，并分别使用 `switch-save-draw`、`switch-save-on-error` Toolkit target 请求切换；`shortcutTarget` 标识当前窗口是否持有全局快捷键目标租约，`activate-shortcuts` 用于取得该租约。`ControlHostState` 还携带 `taskConfigs` 摘要与 `activeTaskConfig` 激活 id，供侧边栏显示配置下拉。

Task 协议（`src/webview/task.ts`）定义任务配置面板：

- `TaskConfigSummary` — `{ id, name, order, count }` 配置摘要，按 `order` 升序下发
- `TaskHostState` — 复用 `interfaceConfigJson`（激活配置任务的镜像）供兼容过滤与选项渲染；另有 `taskConfigs`、`activeTaskConfig`、`taskConfigErrors`（被跳过的坏文件名）
- `TaskActionResult` — 所有会失败的写操作（配置新建/重命名/复制/删除/排序/切换、任务增删/清空/排序/选项编辑、应用预设）均以 request-response 返回 `{ ok: true } | { ok: false; error: string }`
- `translate` — `$locale` 键解析：语言包未加载或键缺失时返回空串（Task 面板据此回退 PI 规定的 `name`）
- `resolveIcon` — Task 面板专用：host 把 interface 中相对路径的 icon 解析为 data URL（也接受 `http(s)://` / `data:`）
- `runTask` — 只运行指定 key 的任务一次：host 用该任务单独构建 runtime 并启动实例，返回 `TaskActionResult`
- `resolveDescription` — Task 面板专用：按 PI 协议解析 description 的 `$locale`、相对文件路径或 `http(s)` URL，返回 `{ content, basePath }`；前端用 Markdown 渲染、净化并按 `basePath` 解析图片

Crop 协议的 `CropSettings` 仅同步用户可配置的裁剪交互和可视化参数（含自定义下载保存目录 `saveDir`，配合 `requestPickFolder` 命令选取；放大镜 `loupeEnabled` / `loupeSize` / `loupeZoom` / `loupeGrid`），以及面板布局偏好 `sidePanel`（右栏显示识别测试 / 颜色 / 涂绿 / ROI 计算 / 导出 / 设置 / 隐藏，无法识别的旧值落回默认）、`testTarget`（识别测试上次选中的目标）、`nodeRoiSource`（节点试跑使用节点自身 ROI 或画布选区）、`pipelineVersion`（复制 pipeline 片段用 v1 平铺还是 v2 纵深）；结果框线只用 `recoStroke` / `recoFont`。Canvas 背景色不属于协议设置，由 Webview 直接跟随 VS Code 编辑器主题。

Crop 协议的一次性识别结果统一为 `CropToolResult = { detail, failure? }`：`detail` 是 `maa.RecoDetailWithoutDraws` 的 JSON，`failure.message` 是宿主已本地化的文案（Webview 不再需要维护 agent 相关文案）。`requestReco` 返回 `CropToolResult | null`（`null` 表示用户取消了节点选择），可选 `roi` 字段把画布选区作为节点 `roi` 的 pipeline_override 传入；`requestColorMatch` 携带 `ColorMatchOptions`（roi/method/lower/upper/count/connected，`lower`/`upper` 为多区间数组）。快速识别的 agent 会话由宿主在面板全部关闭或 interface/pipeline/资源变更时主动释放（不经过 webview 协议）。截图/上传返回 `CropImageResult`、保存返回 `CropSaveResult`（含相对资源 image 目录的 `relativePath`，用户取消时为 `null`）：失败原因由宿主本地化，Webview 用 `null` 表示用户取消、用 `failure` 表示失败；`requestReveal` 用于显式打开保存目录，避免保存后自动抢焦点。

### 2. 通用协议基类型

`src/webview/base.ts` 定义：

- `HostToWeb<Impl>` / `WebToHost<Impl>` — 内置命令 + 自定义命令的泛型组合
- `HostStateBase` — 通用状态字段（`isMAA`、`fwStatus`、`locale`、`tooltipDisabled`）
- `ImplType` — 命令基础类型
- `seq` 字段支持 request-response 模式

### 3. 日志类型

`LogCategory` — winston 日志级别联合类型。

## 抽象边界

- **纯类型库**，零运行时代码（`LogCategory` 类型除外）
- 通过 tsdown 构建为 ESM + dts，发布到 npm
- 使用 `@maaxyz/maa-node` 和 `@nekosu/maa-pipeline-manager` 类型但不转发
