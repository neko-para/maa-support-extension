# Maa Pipeline Manager — 产品定义

> ⚠️ 本文档由 AI 生成，主要用于辅助 AI 理解项目。内容可能与实际代码不同步，请注意甄别。

## 包标识

- **npm 包名**: `@nekosu/maa-pipeline-manager`
- **类型**: 核心语法解析支持库
- **版本**: 1.0.12

## 目标用户

本包是 monorepo 内部的核心引擎库，直接消费方包括：

- `@mse/extension` — VSCode 插件的所有语言特性
- `@nekosu/maa-tools` — CLI 检查器的 pipeline 加载和诊断
- `@mse/webview` — 仅通过 `./logic` 使用浏览器端运行时配置构建
- 间接消费方：通过 `@nekosu/maa-tools/pm` 子路径导出的外部用户

## 核心能力

### 1. Pipeline 文件解析

解析 JSON/JSONC 格式的 pipeline 文件，将原始 JSON AST 转换为结构化的符号图：

- **任务声明**: 解析任务定义中的所有属性和子结构
- **任务引用**: 提取 `next`、`sub`、`template`、`roi`、`target`、`color_filter` 等引用
- **锚点**: 解析 `[Anchor]`、`[JumpBack]` 等属性注解
- **图片引用**: 提取模板图片路径引用
- **Locale 引用**: 提取 `focus` 中的语言引用——简写（纯字符串）与完整写法（对象的 `content`）都参与，`display` / `trace` 不算模板内容
- **颜色定义**: 解析 RGB/HSV 颜色范围
- **`recognition`/`action` 对象格式**: MaaFramework V2 语法
- **`baseTask` 继承 和 `@` 表达式**: MaaAssistantArknights 语法

### 2. Interface 文件解析

解析 `interface.json`/`interface.jsonc` 配置文件：

- Controller 定义和引用
- Resource 路径引用（含 `{PROJECT_DIR}` 解析）
- Task 定义和选项配置
- Option 定义（select/checkbox/switch/input）
- Preset 预设配置
- Group 分组（logic 类型包含 `group` / `task.group`，供 UI 按分组展示任务）
- Import 依赖
- 多语言 locale 路径映射

### 3. 自定义识别/操作解析器

支持通过 `ParserConfig` 注入自定义的 recognition 和 action 解析器，使外部消费者可以为自定义识别/操作类型提取特定的参数引用。

自定义解析器同时应用于资源 pipeline、主 interface 和 import interface 中的 `pipeline_override`。其结果以 `task.custom_task`、`task.custom_anchor`、`task.custom_template` 判别类型保留自定义解析元数据，但与标准引用共同进入 `TaskInfo.refs`、`LayerInfo`、诊断和语言功能数据流。

### 4. 分层任务存储

`LayerInfo` 提供父子层的任务存储，支持：

- 按层查找任务（含 MAA `@` 后缀追踪）
- 跨层合并声明和引用
- 任务配置求值（合并 `$Default`、识别类型默认值等）

`LayerInfo.toggleMode()` 会从 AST 重新序列化整个任务，无法保留 JSONC 注释。该方法仅为公开 API 兼容而保留并已标记弃用，不应再用于编辑器操作。

### 5. Node.js 内容源抽象

- `FsContentLoader` / `FsContentWatcher` — 文件读写和 chokidar 监视；macOS 默认使用 polling，避免大型资源初次扫描时为每个匹配文件创建 `fs.watch` 句柄并触发 `EMFILE`。调用方可通过 `FsContentWatcherOptions` 显式覆盖 watcher 选项
- `ContentJson<T>` — 带 debounce flush 的 JSON/JSONC 文件监视
- `Bundle` / `BundleManager` — pipeline 资源目录管理；模板图片（`image/*.png`）新增或覆盖都会发出 `imageChanged`，消费方缓存解码后的图片时据此失效
- `InterfaceBundle.resolvePaths(controller, resource)` — 在不切换 active 状态的情况下计算有序资源路径，供批处理消费者规划隔离任务

`IContentLoader` / `IContentWatcher` 用于在 Node.js host 内替换内容来源，例如让 VS Code 未保存文档覆盖磁盘内容；它们不抽象 `Bundle`、`InterfaceBundle` 的文件路径、事件循环和目录监视语义，因此不是通用的浏览器文件系统适配层。

### 6. 诊断引擎

对 pipeline 和 interface 文件进行完整性检查（约 25 种诊断类型）：

- 任务冲突检测
- 未知引用检测（任务、锚点、图片、属性）
- 重复条目检测
- 模板路径格式验证
- Locale 完整性检查
- Option 类型正确性验证
- Preset 一致性验证

### 7. 运行时配置构建

从 interface 配置和用户选择构建可执行的运行时对象：

- `buildControllerRuntime()` — 构建控制器运行时常量；默认读取 MaaFramework 全局常量，也可通过第三个参数显式注入 `ControllerRuntimeConstants`，供无原生绑定的浏览器预览等环境使用
- `type: 'Linux'` 的控制器会从 interface 元数据（`linux.screencap` / `linux.input`）和用户配置组装一份客户端侧 JSON（含 `pipewire_source` / `display_no` 等 client-only 标记字段），由 maa-server 连接时解析并注入 `pw_node_id` / `eis_socket_path`；`screencap_method` / `input_method` 在 JSON 中为数字（binding 导出的常量为字符串，必须经 `Number()` 转换，否则原生创建控制器会失败）；`pipewire_source: 'Portal'` 尚未接入（详见 [docs/TODO.md](../../TODO.md) TODO-37），构建时直接返回错误字符串
- `type: 'IOS'`（需 MaaFramework ≥ 5.16.0）用 `ios.udid`（用户配置优先于 interface 元数据）与元数据 `ios.screencap` / `ios.connection` / `ios.config` 组装 `[udid, screencap, connection, configJson]`，`screencap` 的 `Stream|ScreenshotService` 组合串按 `IOSScreencapMethod` 逐项按位或；`type: 'MacOS'`（需 MaaFramework ≥ 5.10.0）用用户配置 `macos.window_id` 与元数据 `macos.screencap` / `macos.input` 组装 `[window_id, screencap, input]`，默认 `ScreenCaptureKit` / `GlobalEvent`
- 控制器的屏幕适配字段 `display_short_side` / `display_long_side` / `display_expand` / `display_raw` 会原样带入 controller runtime，由 maa-server 落到 MaaFramework 控制器；四者互斥
- `buildResourceRuntime()` — 构建资源路径运行时
- `buildOption()` — 解析选项依赖链，按**深度优先（先序遍历）**展开：子选项紧跟在父选项之后（而非堆到所有根选项末尾），该顺序同时决定 `pipeline_override` 的合并次序——父项先于子项、同级按定义顺序、`global/controller/resource/task` 各层的整棵子树依次排在其后层之前（后合并覆盖先合并）
- `buildTaskRuntime()` — 构建带 pipeline override 的任务运行时

Select、Switch 和 Checkbox 在用户未提供显式配置时均使用各自的 `default_case`。Checkbox 默认选中的 case 会参与子选项依赖解析和 `pipeline_override` 构建，其多个 case 的子选项按 `cases` 定义顺序展开。

### 8. 新增 controller 字段 checklist

给 `interface.json` 的 controller 增加一个字段时，按下面 5 点过一遍，避免漏层：

1. **类型** — [interfaceRuntime.ts](../../../pkgs/maa-pipeline-manager/src/logic/types/interfaceRuntime.ts) 的 `ControllerRuntimeBase`：加字段声明（值类型照协议）。
2. **构建拷贝** — [controller.ts](../../../pkgs/maa-pipeline-manager/src/logic/runtime/controller.ts) 的 `buildControllerRuntime`：把 `ctrlInfo.<field>` 放进 `baseOption`。漏了字段止步于解析结果、进不了 runtime。
3. **绑定落地** — [maa.ts](../../../pkgs/maa-server/src/maa.ts) 的 `updateCtrl`：把 runtime 字段设到 MaaFramework 控制器。纯客户端字段（如 `permission_required`）跳过这步。
4. **解析器（条件）** — [interface.ts](../../../pkgs/maa-pipeline-manager/src/parser/interface/interface.ts) 的 `parseController`：仅当字段是路径 / 引用 / 多语言语义（如 `attach_resource_path`、`option`）时才需要；普通标量字段不用动。
5. **排序与文档** — [parser.ts](../../../pkgs/prettier-plugin-maafw-sort/src/parser.ts) 的 `controllerEntryKeys` 加入字段以保持排序稳定，并同步本目录与 maa-server 的 models 文档。

其中 1–3 是让字段真正生效的必改项；4 视字段语义按需；5 只影响规范与文档。

## 抽象边界

本包提供两个明确的运行时入口：

- `@nekosu/maa-pipeline-manager` — Node.js 入口，包含文件加载、chokidar 监视、路径编排、解析和诊断
- `@nekosu/maa-pipeline-manager/logic` — 浏览器安全入口，只包含 interface 类型和无 I/O 的 runtime/option 构建

浏览器消费者必须使用 `./logic`，不得从主入口导入。CI 会以 browser platform 实际打包该子路径，防止 Node.js API 越过入口边界。
