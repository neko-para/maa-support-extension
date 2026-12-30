# Maa Server — 产品定义

> ⚠️ 本文档由 AI 生成，主要用于辅助 AI 理解项目。内容可能与实际代码不同步，请注意甄别。

## 包标识

- **npm 包名**: `@nekosu/maa-server`
- **类型**: MaaFramework 代理进程

## 目标用户

- `@mse/extension` — VSCode 插件通过 JSON-RPC 连接此进程
- 不直接面向终端用户

## 存在的理由

VSCode 插件进程可能无法以管理员权限运行，而某些 MaaFramework 操作需要管理员权限。此包作为独立子进程运行以解决此问题。

## 核心能力

### 1. MaaFramework 加载

- 动态加载指定路径的 `@maaxyz/maa-node` 原生绑定
- 支持运行时切换 MaaFramework 版本（通过 `module` 选项指定路径）

### 2. 控制器管理

通过 MaaFramework API 管理多种控制器类型（ADB、Win32、PlayCover、Gamepad、Linux、IOS、MacOS、自定义控制器等），提供统一的创建、更新接口。

`updateCtrl` 按 runtime 的屏幕适配字段设置控制器截图缩放：`display_short_side` → `screenshot_target_short_side`、`display_long_side` → `screenshot_target_long_side`、`display_expand` → `screenshot_target_expand`、`display_raw` → `screenshot_use_raw_size`。四者互斥，按 short → long → expand → raw 的顺序取第一个有值的字段。

Linux 控制器（需 MaaFramework ≥ 5.13.0-beta.3）：

- 从客户端配置 JSON 读取 `screencap_method` / `input_method`，通过 `maa.LinuxController` 创建
- PipeWire 截图（Gamescope 直连）或 Libei 输入时，通过 `maa.LinuxController.find_gamescope_instances()` 按 `display_no` 匹配目标 gamescope 实例，注入 `pw_node_id` / `eis_socket_path`；匹配不到、或匹配到的实例没有 PipeWire 节点（`pipewire_node_id === 0`）时回退到第一个带 PipeWire 节点的实例（与 MaaPiCli 一致）。`display_no` 在从配置 JSON 中剥离前取出，否则无法参与匹配
- `pipewire_source=Portal` 暂不支持（协议能力缺口，有意不实现，见 [docs/TODO.md](../../TODO.md) TODO-37）：客户端侧构建 runtime 时即返回错误，服务端另有兜底（返回 `false` 并记录日志）
- 非 Linux 平台上 `updateCtrl` 对 Linux 控制器直接返回 `false`（binding 的 `new maa.LinuxController()` 会抛 `TypeError`，而非返回未连接）
- 当前选中的 MaaFramework 缺少所需 API（`find_gamescope_instances` / `find_wlr_compositor`，5.13.0-beta.3 起提供）时，`updateCtrl` 与设备扫描直接返回失败/空列表，不抛 `TypeError`；`fetchConstants` 在该版本之前的框架上回退硬编码 Linux 常量表，保证 host 侧常量表形状完整
- binding 导出的 Linux 常量为字符串（uint64 转字符串，如 `"4"`），配置 JSON 中为数字，比较时统一经 `Number()` 转换；该契约由测试使用 `buildControllerRuntime` 的真实产物验证

IOS 控制器（需 MaaFramework ≥ 5.16.0，真机 iPhone/iPad，经 xdb Server）：

- 通过 `maa.IOSController` 创建；`udid` 取自用户配置或 interface 元数据 `ios.udid`，缺省时报错而不是落到空 UDID
- `screencap` 支持 `Stream|ScreenshotService` 组合串，构建时按 `IOSScreencapMethod` 常量按位或（binding 常量为字符串）；`connection` 按 `IOSConnectionMethod`（Auto/USB/WiFi）映射；`ios.config` 原样序列化为 JSON 传入
- 当前框架缺少 `IOSController`（< 5.16.0）时 `updateCtrl` 返回 `false` 并记录日志，设备扫描返回空列表

MacOS 控制器（需 MaaFramework ≥ 5.10.0，仅 macOS）：

- 通过 `maa.MacOSController` 创建；`window_id` 取自用户配置（`MacOSController.find()` 返回的窗口句柄数值），缺省时报错；客户端扫描时按 interface 元数据 `macos.title_regex` 过滤窗口
- `screencap` / `input` 由 interface 元数据 `macos.screencap` / `macos.input` 映射到 `MacOSScreencapMethod` / `MacOSInputMethod`，未配置时默认 `ScreenCaptureKit` / `GlobalEvent`
- 非 macOS 平台或框架缺少 `MacOSController` 时 `updateCtrl` 返回 `false` 并记录日志

### 3. 任务执行

- 创建和销毁 Tasker 实例
- 绑定 Controller、Resource 到 Tasker
- 注册 CustomAction 和 Agent
- 发布任务到 Tasker
- 停止任务执行

### 4. 图像工具

在独立 MaaFramework 实例中执行一次性识别操作：

- **OCR**: 对图像执行文字识别
- **模板匹配**: 使用自定义模板图像进行匹配
- **颜色匹配**: 对图像执行一次 `ColorMatch`，参数（method/lower/upper/count/connected/roi）经归一化后作为 pipeline_override 传入，非法参数在进入原生层前返回 `internal` 失败；与模板匹配共用 fake resource
- **识别测试**: 加载资源包，运行指定任务的识别 pipeline。节点包含 `Custom` 识别时，按 interface 声明的 agent 上下文按需启动 agent 并绑定到同一 Resource，用 `custom_recognition_list` 校验注册覆盖；可选 `roi` 参数通过 `pipeline_override` 覆盖节点的 `roi` 字段（Crop 面板选画布选区时传入），其他节点参数不变；资源与 agent 会话会缓存复用（空闲 5 分钟、宿主请求释放或启动正式实例时销毁；宿主在 interface/pipeline/资源变更（含覆盖已有模板图片）后会请求释放，并在识别前等释放完成，避免用旧定义做识别）。返回 `ToolResult`（`detail` + 结构化 `failure`），未注册的 Custom 识别不会被静默当作「未命中」。会话内 agent 已启动却仍缺识别名时直接返回 `unregistered` 并作废会话，不再重复启动；正式实例持有 interface 写死的同名 `identifier` 时返回 `agent-in-use`，避免两个同名 agent 互相抢占；资源没有节点、任务未进入 custom action 时返回内部失败而不是取消或未命中

### 5. 设备发现

- `refreshAdb(adbPath?)` — 扫描 ADB 设备；可选透传指定的 adb 路径
- `refreshDesktop()` — 扫描桌面窗口
- `refreshGamescope()` — 扫描 gamescope 实例（`[display_no, pipewire_node_id, eis_socket_path]`）；MaaFramework 不支持 Linux 控制器时返回空列表
- `refreshWlrCompositor()` — 扫描 Wayland 合成器 socket（`[id, socket_path, socket_name]`，由 MaaToolkit 枚举 `$XDG_RUNTIME_DIR/wayland-*` 并逐个尝试连接）；MaaFramework 不支持 Linux 控制器时返回空列表。`updateCtrl` 与这两个扫描共用 `maa.ts` 中的 `findGamescopeInstances` / `findWlrCompositor`
- `refreshIos()` — 扫描 xdb 已连接的 iOS 设备（`IOSDevice`）；框架不支持 IOS 控制器或 xdb 未就绪时返回空列表
- `refreshMacos()` — 扫描 macOS 窗口（`DesktopDevice`）；框架不支持 MacOS 控制器或非 macOS 平台时返回空列表

### 6. 截图

- 通过控制器获取当前屏幕截图
- 本次截图失败时返回 `null`，避免误用控制器缓存的上一帧
- 可指定运行中的 Tasker 实例，或在空闲时使用缓存 controller

### 7. Agent 进程管理

- 通过回调 Host 启动 agent 子进程或调试会话
- 管理 agent 生命周期
- 一次性识别工具复用同一套启动/连接逻辑（`agent.ts`）：注入 `VSCODE_MAAFW_AGENT*` 环境变量、等待连接与宿主终止通知、失败时按约定等 connect settle 后销毁 client；快速识别的 agent 调用设有限超时，配合宿主终止通知判断假死
- `agent.ts` 记录已连接且未销毁的 agent 及其 interface 声明的 `identifier`（`isAgentIdentifierInUse`），快速识别启动 agent 前据此避开正式实例占用的同名 identifier

## 连接协议

- **启动方式**: `node server.mjs <base64(json_options)>`
- **传输层**: TCP socket (`127.0.0.1:{port}`)
- **RPC 协议**: JSON-RPC (via `vscode-jsonrpc`)
- **协议定义**: [@nekosu/maa-server-proto](../maa-server-proto/models/)
