# Extension — 技术架构

> ⚠️ 本文档由 AI 生成，主要用于辅助 AI 理解项目。内容可能与实际代码不同步，请注意甄别。

本包遵循 [通用技术约定](../extra/common-tech.md)。

## 模块架构

```
src/
├── extension.ts              # 插件入口 (activate/deactivate)
├── utils/                    # 扩展级工具
│   ├── config.ts             # maatools.config.mts 加载 (jiti)
│   ├── fs.ts                 # 工作区文件系统辅助
│   ├── logger.ts             # Winston 日志与 VS Code OutputChannel 适配
│   ├── settings.ts           # VSCode 设置读取
│   ├── eval.ts               # MAA 表达式求值错误代理
│   └── webview/              # Host 侧 WebviewProvider 与开发模式 iframe 代理
│       ├── view.ts           # 侧边栏 WebviewViewProvider
│       ├── panel.ts          # 独立 WebviewPanel
│       └── forward.html      # Vite HMR 消息桥
├── tools/                    # 服务端处理工具
│   └── jimp.ts               # 精简 Jimp (PNG + crop)
└── service/                  # 服务层
    ├── index.ts              # 服务创建和初始化编排
    ├── registry.ts           # 零运行时实现依赖的服务 live bindings
    ├── context.ts            # DisposableHelper / BaseService 基类
    ├── state.ts              # StateService — 工作区状态持久化
    ├── shortcut.ts           # ShortcutService — 全局快捷键目标租约和跨窗口请求转发
    ├── native.ts             # NativeService — MaaFramework 二进制管理
    ├── server.ts             # ServerService — RPC 连接管理
    ├── mpe.ts                # MPE iframe 面板、握手、宿主节点导航、Anchor 上下文、版本稳定快照、sidecar 加载与保存
    ├── mpeProtocol.ts        # mpe-embed 协议校验与类型、JSONC 写回、`.mpe.json` 合并/拆分、sidecar 判定、加载授权
    ├── root.ts               # RootService — 资源根目录扫描
    ├── interface.ts          # InterfaceService — 接口包管理
    ├── taskConfig.ts         # 任务配置文件的解析、枚举与原子写入（config/mse-*.json）
    ├── launch.ts             # LaunchService — 任务启动编排
    ├── command.ts            # CommandService — VSCode 命令注册
    ├── debug.ts              # DebugService — 调试适配器
    ├── diagnostic.ts         # DiagnosticService — pipeline 诊断
    ├── statusBar.ts          # StatusBarService — 状态栏
    ├── agent.ts              # AgentService — agent 子进程管理
    ├── webview/
    │   ├── control.ts        # WebviewControlService — 控制面板
    │   ├── launch.ts         # WebviewLaunchPanel — 启动面板
    │   ├── task.ts           # WebviewTaskConfigService — 任务配置面板（单例编辑器标签页）
    │   └── crop.ts           # WebviewCropPanel — 裁剪面板
    ├── language/
    │   ├── interface/        # interface.json 语言特性提供者
    │   │   ├── base.ts
    │   │   ├── codeLens.ts
    │   │   ├── completion.ts
    │   │   ├── definition.ts
    │   │   ├── documentLink.ts
    │   │   ├── hover.ts
    │   │   └── reference.ts
    │   └── pipeline/         # pipeline 文件语言特性提供者
    │       ├── base.ts
    │       ├── codeAction.ts
    │       ├── codeLens.ts
    │       ├── color.ts
    │       ├── completion.ts
    │       ├── definition.ts
    │       ├── documentLink.ts
    │       ├── hover.ts
    │       ├── inlayHint.ts
    │       ├── reference.ts
    │       └── symbol.ts
    └── utils/                # 服务级工具
        ├── rpc.ts            # TCP JSON-RPC 通信 (vscode-jsonrpc)
        ├── process.ts        # 子进程启动 + UAC 提权
        ├── content.ts        # VSCode 内容加载器/监视器适配器
        ├── png.ts            # PNG data URL 辅助
        ├── interfaceReveal.ts # interface 声明/引用定位（控制面板与任务面板共用）
        ├── debounce.ts       # debounce 工具
        ├── flush.ts          # FlushHelper 抽象类
        ├── promise.ts        # makePromise() 延迟 Promise
        └── color.js/.d.ts    # HSV→RGB 转换
```

## MPE iframe 协议

MSE 作为 MPE iframe 宿主使用 `mpe-embed` v1.4.0，1.x 消息仍按主版本兼容。`mpe:init` 通过 `hostNodeNavigation: true` 声明外部节点由宿主导航；MPE 发送带 `requestId` 的 `mpe:navigateNodeRequest` 后，MSE 复用 `InterfaceBundle.topLayer.getTask()` 查找定义，打开非预览 JSON 标签和对应 MPE 面板，再返回 `mpe:navigateNodeResult`。目标面板只在匹配的 `mpe:loadResult` 成功后接收 `mpe:selectNode` 与 `mpe:focusNode`。

嵌入保存的模式由 MPE 自己决定并在 `mpe:saveData` payload 中回传。`mode: separated` 时 MPE 发送已拆分的 `pipeline` 与 `config`，MSE 仅负责在同一次 `WorkspaceEdit` 中写入 Pipeline 和 `.mpe.json` sidecar；`mode: integrated` 时 MSE 写入完整 Pipeline 并清理旧 sidecar。只有旧版消息缺少 `mode` 时，才按 sidecar 存在性进行兼容判断，宿主不覆盖 MPE 的保存模式。

`mpe:loadPipeline` 同时携带来自 `InterfaceBundle.topLayer.getAnchorList()` 的 `anchorDefinitions`，每项包含 Anchor 名、声明节点、文件名、相对路径和当前文件标记。这些数据只用于 iframe 内展示定义上下文，Anchor 不走宿主导航。Anchor 索引采集失败时降级为空列表，不阻断 Pipeline 本身加载。

## 服务类层次

```
DisposableHelper
  └── BaseService
       ├── StateService
       ├── ShortcutService
       ├── NativeService
       ├── ServerService
       ├── RootService
       ├── InterfaceService
       ├── LaunchService
       ├── CommandService
       ├── DebugService
       ├── DiagnosticService
       ├── StatusBarService
       ├── AgentService
       ├── WebviewControlService
       ├── WebviewTaskConfigService
       ├── InterfaceLanguageProvider → Interface*Providers
       └── PipelineLanguageProvider → Pipeline*Providers
```

## 服务组合与依赖

`service/index.ts` 是唯一 composition root，负责按以下阶段启动服务：

1. 初始化 VS Code extension context
2. 按构造依赖顺序创建核心服务，每个服务构造完成后立即通过 `registerServices()` 增量发布到 `service/registry.ts`
3. 构造依赖核心服务的 Language/Webview Provider
4. 按显式顺序执行各服务的异步 `init()`

服务实现只从 `registry.ts` 读取其他单例，不得反向导入 `index.ts`。每个核心服务在后续服务开始构造前完成发布，保证构造函数读取的前置依赖已经存在。registry 对实现类全部使用 `import type`，编译后没有指向服务实现的运行时依赖，因此不会形成 `index → implementation → index` 的 ESM 环。架构测试使用 TypeScript AST 检查这些约束。

当前服务均服从 VS Code extension 的单实例生命周期，且 Server/Agent 等领域存在双向协作；引入第三方 DI 容器不会消除这些领域关系。类型化 registry 加显式 composition root 已覆盖初始化顺序和运行时模块环问题，因此不增加 DI 框架。

## 跨窗口全局快捷键

`ShortcutService` 在扩展的 `globalStorageUri/shortcut-control` 下维护跨窗口协调文件：

- 每个窗口用 session 文件发送心跳；`target.json` 记录唯一目标，后激活窗口会取得租约，超时或关闭后租约失效
- 非目标窗口通过临时文件原子改名投递请求；文件监听负责唤醒，轮询负责兜底，目标窗口删除请求后执行

该机制只转移快捷键命令的执行目标，不终止其他窗口中已经运行的 Maa 实例。

## 固定项目路径约定

以下路径是插件与项目、工具链之间的固定约定，不提供额外配置项：

- 工作区根目录存在 `src/MaaCore` 时，可靠地识别为 MaaAssistantArknights 项目并启用 MAA 兼容模式
- 每个 interface 项目的 `config/maa_pi_config.json` 是 MaaPiCli 的用户配置文件（MaaFramework 内核与 MaaToolkit 都不读它），插件在其中保存 controller/resource/`__locale` 等全局配置；其中 `task` 仅镜像当前激活的任务配置，供 Launch 和旧版插件使用
- 每个 interface 项目的 `config/mse-<id>.json` 是任务配置的私有真源（一配置一文件，字段为 `version/name/order/task`），只在非 MAA 模式读写；`config/maa_pi_config.json.task` 不是真源，加载时会用 `mse-*.json` 的激活配置重新镜像。该文件不属于 MaaFW/MaaPiCli 的 schema，MaaPiCli 即便重写 `maa_pi_config.json` 也只影响镜像
- 工作区根目录的 `maatools.config.mts` 是 maa-tools 配置入口；插件同时监视该文件的变更

## interface 数据合并与 label 语义

`InterfaceService.interfaceJson` 在主 interface 之上合并 import 片段：`task` 追加、`option` 对象合并（同名以后导入文件为准）、`preset` 追加、`group` 追加并按 `name` 去重（保留先出现的项），与 PI 协议的合并规则一致。webview 只拿这份合并结果，不需要自己处理 import。

label 展示遵循 PI 协议：`label` 是显示名，**未设置时回退 `name`**；`$` 开头的 label 由 host 的 `translate` 解析，语言包未加载或键缺失时返回空串，让前端落到 name 回退（避免把 `$key` 直接显示给用户）。

## 任务配置数据流

任务配置以 `config/mse-*.json` 的文件集合为磁盘真源：

- `loadInterface()` 末尾调用 `loadTaskConfigs()` 枚举 `config/mse-*.json`；非 `mse-*` 文件（含 `maa_pi_config.json`）、临时文件与无法解析的坏文件都跳过，坏文件记日志并在任务配置面板顶部提示、不阻塞其余配置。没有任何配置时创建一个空「默认配置」，**不从旧 `maa_pi_config.json.task` 迁移**
- 加载时补齐并跨配置去重任务的 `__key`，按 `order` 升序排列；缺失或重复的 `order` 规范化后回写
- 任务身份只由 `__key` 决定：允许同一配置内出现多条同名任务，各自保存独立的选项列表；添加、排序、编辑、删除和单次运行都按 `__key` 定位，`name` 仅用于查找 interface 中的任务声明
- 激活配置 id 存 `StateService.state.activeTaskConfigByInterface`（workspaceState，按 `interfaceRelative` 键）；缺失或失效时优先选择与 `maa_pi_config.json.task` 内容一致的配置，否则回落 `order` 最小者
- 任何任务变更统一走 `commitTaskConfigs()`：写激活配置的 `mse-<id>.json`（先写 `.tmp` 再 `rename`，原子替换）→ `interfaceConfigJson.task = active.task` → `reduceConfig()` 写 `maa_pi_config.json` → 触发 `interfaceConfigChanged`。控制面板与任务配置面板都订阅该事件，从同一份快照读取任务，不存在第二个数据源
- 配置级 CRUD / 排序只改对应的 `mse-*.json`；切换激活配置会更新 workspaceState 并重写 `task` 镜像；删除激活配置时回落到相邻配置（优先后一个）。最后一个配置与正在运行/被启动占用的配置拒绝删除
- MAA 模式下 `loadTaskConfigs()` 直接跳过：不扫描/创建 `mse-*.json`，不镜像 `task`；`maa.open-task-config` 命令同样拒绝并提示在 MAA GUI 配置任务

## maa-server 连接生命周期

插件采用按需重连，而非后台定时重试：

- RPC 连接断开后，`RpcManager` 清空当前连接并发出 `connectionLost`，`ServerService` 将状态栏更新为断开
- 后续启动任务、截图或其他需要服务端的操作会调用 `ServerService.ensureServer()`，重新启动 maa-server 并建立连接
- 断线意味着子进程内的 Maa 运行实例已经丢失，重新连接不会也无法恢复原任务，因此断线后不立即启动空闲子进程

### 启动失败自愈

`setupInstance` 失败时（`init-resource-failed` / `init-instance-failed`、没有 handle，或调用直接以 `ResponseError` 拒绝）会调用 `ServerService.kill()` 重建 maa-server，然后重试一次。maa-server 是长驻进程，上一次启动残留的 Agent 连接与原生对象都留在里面，重建进程是唯一可靠的复位手段；自动化这一步后用户不必重启编辑器（root cause 见 [TODO-38](../../TODO.md)）。

`RpcManager.kill()` 同步清空 `conn`：紧随其后的 `ensureServer()` 必须重新建连，否则会把正在废弃的连接当成可用连接。

agent 在连接期间退出时，setup 不必等满 `agentTimeout`：`startDebugSession` 把返回的 handle 写入 `config.__mse_agent_id`，调试会话终止事件会原样带回，`setupAgent` 据此立即中止等待并走失败分支。`onDidStartDebugSession` 同样按 handle 过滤，并发启动的无关调试会话不会被误认。

### IPC 错误处理

两端 dispatcher 都用 `Promise.resolve().then(...).catch(...)` 收口而不是 `try/catch`——handler 基本都是 `async`，`try/catch` 只能拦住同步抛出。调用侧同样分两类：

- `stopAgent`、`pushNotify` 等清理与通知调用不参与控制流，统一吃掉拒绝并降级为日志（`stopAgentSilently`、sink 内的 `try/catch`）
- 调试会话终止后按 session id 摘除 `AgentService.agents` 里的残留记录，避免 `stopDebugging()` 打在已失效的会话上（编辑器会以 `debug session not found` 拒绝）
- `agentStopped` 只在已有连接时发送：`kill()` 重建窗口内 `stopAll` 的 terminate 事件仍会异步到达，此时并发 `ensureServer()` 会让 `ensureConnection` 杀掉重试刚启动的进程；且新建的 server 不持有旧 agent 的 watcher，通知无意义
- `postStop`、`destroyInstance`、`agentStopped` 的失败只记录警告，不再向对端抛协议错误

### 实时会话结束

`WebviewLaunchPanel` 每个会话只发送一次 `realtimeEnd`，webview 收到后不再向分析器转发任务事件：

- 主动停止：`stop()` 等 `postStop` 返回（或失败）后发送 `stopped`。重复停止和批次收尾的 `finish()` 都不发送，避免丢掉当前任务的结束事件
- 批次正常跑完：`finish()` 发送 `finished`，包含其中有任务普通失败的情况
- 关闭面板：`dispose()` 立即发送 `disposed`

### 项目启动时连接

VS Code 设置 `maa.controller.connectOnStartup` 开启后，插件在当前 interface 配置加载完成时尝试连接配置中的控制器；资源切换时也会执行一次。该设置默认关闭，不会改变现有的按需连接行为。

`maa.controller.autoDetectOnStartup` 可在上述连接失败或配置不完整时启用自动发现；单独开启它也会触发启动时连接：

- ADB 使用 `AdbController.find()`（透传已有的 `adb_path`）；只有唯一设备且控制器连接成功后才写回 `config/maa_pi_config.json`，已匹配但字段不完整的配置会被补全
- Win32 和 Gamepad 使用 `Win32Controller.find()`，并应用 interface 中的 `class_regex` / `window_regex`；只有唯一窗口匹配时才写回句柄
- IOS 使用 `IOSController.find()` 枚举 xdb 已连接设备，只有唯一设备时写回 `udid`；MacOS 只在 macOS 上通过 `MacOSController.find()` 枚举窗口，应用 interface 的 `title_regex` 后只有唯一窗口匹配时才写回 `window_id`（IOS 需 MaaFramework ≥ 5.16.0，MacOS ≥ 5.10.0）
- PlayCover 只能使用已有 address，Fixed Image 不需要外部连接

自动检测会先用内存中的合并配置构建 runtime 并调用 `updateController()`；连接成功后才持久化检测结果，避免失败连接覆盖已有配置。

多个设备或窗口匹配时不会擅自选择；自动发现成功后复用标准 `updateController()` 连接路径。这样项目只需提供 controller 的声明和匹配规则，不需要为 MSE 增加项目专用代码。

## MaaFramework Registry 状态

`NativeService` 从 global state 读取镜像类型，并在构造 `MaaVersionManager` 时注入对应 registry。服务公开的 `registry` 访问器直接代理 manager，镜像选择命令不维护第二份运行时状态；manager 再为每次查询和安装捕获操作级快照。

## 扩展级工具

日志和 Host 侧 WebviewProvider 只由 extension 使用，直接位于 `src/utils/`，不再通过独立 workspace 包转发。`logger.ts` 统一配置 Console、VS Code OutputChannel 和文件 transport；`utils/webview/` 负责生产静态页面加载及开发模式 `forward.html` iframe 消息桥。

## 命令归属

VS Code 命令按是否跨领域编排划分归属：

- 单一领域拥有的命令由对应服务或 Provider 注册，例如 MaaFramework 版本选择属于 `NativeService`，控制面板入口属于 `StatusBarService`，locale 提取属于 `PipelineCodeActionsProvider`
- 需要协调多个服务、处理 Quick Pick、编辑器跳转、临时文档或消息提示的应用层命令由 `CommandService` 集中注册
- `CommandService` 只负责 VS Code 交互与流程编排；runtime 构建、任务启动、RPC、interface 状态等核心操作仍由对应服务实现

除非某组命令产生可独立复用的领域逻辑，否则不为缩短构造函数而拆分额外服务，避免扩大模块级服务之间的循环依赖。

## 依赖关系

### 工作区依赖

| 包                             | 角色                  |
| ------------------------------ | --------------------- |
| `@nekosu/maa-server-proto`     | JSON-RPC 协议类型     |
| `@nekosu/maa-types`            | 前后端共享类型        |
| `@nekosu/maa-locale`           | 国际化                |
| `@nekosu/maa-pipeline-manager` | 核心解析引擎          |
| `@nekosu/maa-tasker`           | MAA 任务类型和表达式  |
| `@nekosu/maa-tools`            | `FullConfig` 类型     |
| `@nekosu/maa-version-manager`  | MaaFramework 版本管理 |
| `@nekosu/simple-parser`        | 简单解析器            |

### 外部依赖

| 包                                                | 用途                       |
| ------------------------------------------------- | -------------------------- |
| `@maaxyz/maa-node`                                | MaaFramework 原生绑定      |
| `@vscode/debugadapter`                            | 调试适配器协议实现         |
| `@vscode/debugprotocol`                           | 调试适配器协议类型         |
| `vscode-jsonrpc`                                  | JSON-RPC 通信              |
| `jsonc-parser`                                    | JSONC 解析                 |
| `semver`                                          | 版本比较                   |
| `jiti`                                            | 运行时 TypeScript 配置加载 |
| `uuid`                                            | UUID 生成                  |
| `source-map-support`                              | 源码映射                   |
| `@jimp/core`、`@jimp/js-png`、`@jimp/plugin-crop` | 图片裁剪                   |
| `winston`、`winston-transport`、`triple-beam`     | 结构化日志与 VS Code 输出  |

## 技术选型

| 选择                      | 理由                                                |
| ------------------------- | --------------------------------------------------- |
| `vscode-jsonrpc` over TCP | 子进程需要独立运行（可能提权），TCP 不受 stdio 限制 |
| `jiti` 配置加载           | 允许用户编写 TypeScript 配置，运行时直接加载        |
| Proxy 模式 IPC            | 类型安全的双向 RPC，无需手动序列化                  |
| 自定义 Debug Adapter      | 复用 VSCode 调试 UI 控制任务执行                    |
| Jimp 精简版               | 仅包含 PNG + crop 插件，最小化依赖                  |
| 两套 Language Provider    | 反映两层结构：interface 文件和 pipeline 文件        |

## 日志与存储目录

插件将项目运行产物与内部存储分开管理：

- **插件自身日志**: `context.storageUri/mse.log`（无工作区时回退到 `context.globalStorageUri`）
- **提权启动脚本**: Windows UAC 包装脚本使用带 BOM 的 UTF-8 编码，并固定通过 Windows 系统目录中的 `cmd.exe` 调用 `RunAs`；stdout/stderr 使用 Node 流式 UTF-8 解码，避免非 ASCII 路径和跨数据块中文日志损坏。RPC 建立前若包装进程退出（包括取消 UAC 或 `Start-Process` 失败）会立即终止连接等待，连接超过 60 秒未完成也会超时，并统一清理监听器、socket 和临时脚本
- **MAA 日志和识别绘图**: 默认写入当前活动 interface 项目的 `debug/`。`maatools.config.mts` 可通过 `cwd` 和 `maaLogDir` 覆盖目录；相对 `cwd` 以工作区根目录为基准，相对 `maaLogDir` 以解析后的项目目录为基准。项目目录不可写或没有活动项目时回退到 `context.storageUri/debug/`。活动项目或配置使解析后的日志目录发生变化时会关闭 maa-server，使下次连接使用新目录。
- **上传图片副本**: `context.storageUri/fixed/`，与 MAA 日志目录分离，避免 MaaFramework 日志轮转递归清理 PNG。
- **Native 模块**: context.globalStorageUri/native

## 构建

- **配置**: [tsdown.config.mts](../../../pkgs/extension/tsdown.config.mts)
- **输出**: `release/out/extension.mjs`
- **Server 进程**: 单独构建 → `release/server/index.mjs`
- **Webview 前端**: Vite 构建 → `release/webview/`
- **开发模式**: Vite HMR 通过 `forward.html` iframe 代理
