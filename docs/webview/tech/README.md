# Webview — 技术架构

> ⚠️ 本文档由 AI 生成，主要用于辅助 AI 理解项目。内容可能与实际代码不同步，请注意甄别。

本包遵循 [通用技术约定](../extra/common-tech.md)。使用 Vite 构建（浏览器环境），而非 tsdown。

## 模块架构

```
src/
├── control/                # 控制面板应用
│   ├── main.ts             # Vue app 入口
│   ├── App.vue             # 根组件 (Naive UI config provider)
│   ├── state.ts            # 浅响应式 IPC 快照 (hostState, interfaceJson)
│   │                       #   + computed runtimes via pipeline-manager/logic
│   ├── ipc.ts              # Typed IPC: useIpc<ControlHostToWeb, ControlWebToHost>()
│   ├── views/              # 主视图
│   │   ├── ControllerView.vue
│   │   ├── EvalView.vue
│   │   ├── InterfaceView.vue
│   │   ├── ResourceView.vue
│   │   ├── TaskView.vue    # 只读任务摘要 + 配置切换 + 执行/编辑入口
│   │   └── ToolkitView.vue
├── task/                   # 任务配置面板应用
│   ├── main.ts             # Vue app 入口
│   ├── App.vue             # 根组件（配置损坏提示 + TaskConfigView）
│   ├── state.ts            # TaskHostState 浅响应式快照与摘要/兼容任务 computed
│   ├── ipc.ts              # Typed IPC: useIpc<TaskHostToWeb, TaskWebToHost>()
│   ├── views/
│   │   └── TaskConfigView.vue  # ConfigTabBar + TaskToolbar + TaskList + AddTaskDialog
│   └── components/
│       ├── ConfigTabBar.vue    # 配置 tab、溢出下拉、右键菜单与拖拽
│       ├── ConfigTab.vue       # 单个配置 tab（重命名/关闭）
│       ├── TaskToolbar.vue     # 图标工具条：添加/全展开收起/清空/预设
│       ├── TaskList.vue        # 任务拖拽容器、空状态与预设选择
│       ├── TaskCard.vue        # 折叠卡片 + 选项摘要 + 选项编辑器 + 单次运行
│       ├── OptionPreviewTags.vue # 折叠态选项摘要标签
│       └── AddTaskDialog.vue   # 搜索式多选添加 + 全部添加
├── crop/                   # 裁剪工具应用
│   ├── main.ts             # Vue app 入口 + Buffer polyfill
│   ├── App.vue             # 根组件 (Canvas-based + Naive UI card)
│   ├── state.ts            # CropHostState
│   ├── ipc.ts              # Typed IPC
│   ├── states/             # 状态模块
│   │   ├── canvas.ts       # Canvas 画布状态
│   │   ├── control.ts      # 控制逻辑（指针/键盘事件、ROI、请求用 ROI）
│   │   ├── mode.ts         # 画布单一操作模式（点选/框选/涂绿/圈选互斥）
│   │   ├── greenMask.ts    # 手绘绿色蒙版（画笔/矩形填充）、生成方式与「应用/撤销应用」快照
│   │   ├── autoMask.ts     # 自动去背景：ROI 内背景估计 + 预览
│   │   ├── subjectSelect.ts # 圈选主体：手画区域与区域 mask
│   │   ├── subjectMask.ts  # 圈选主体：颜色模型生成绿幕
│   │   ├── maskApply.ts    # 绿幕统一预览联动与「应用到图像」（不参与状态模块循环导入）
│   │   ├── colorPreview.ts # 取色推荐范围的命中预览
│   │   ├── image.ts        # 图像状态与图片历史
│   │   ├── pick.ts         # 取色与推荐范围
│   │   ├── reco.ts         # 节点识别测试结果
│   │   ├── drawResult.ts   # 画布识别框的候选/勾选/「显示结果」开关（脱离 RecoDetail 组件生命周期）
│   │   ├── loupe.ts        # 跟随光标的方形放大镜（可见性、L 快捷键开关，绘制在 canvas.ts；颜色复用「鼠标指示线色」）
│   │   ├── settings.ts     # 可视化设置
│   │   ├── visible.ts      # 面板布局偏好（右栏面板 / 展开区块 / 识别目标 / 节点 ROI 来源，写回 CropSettings）
│   │   └── quickMatch.ts   # 一次性识别（OCR/模板/ColorMatch）
│   ├── utils/
│   │   ├── 2d.ts           # Pos/Size/Box/Viewport
│   │   ├── copy.ts         # 写剪贴板 + 短暂的「已复制」状态
│   │   ├── pipelineSnippet.ts # ColorMatch/template 片段的 v1/v2 两种输出
│   │   ├── recoDetail.ts   # 识别详情字段取值与一行摘要
│   │   ├── shortcuts.ts    # 快捷键帮助列表（顶栏与工具轨两处「?」浮层共用的唯一数据源）
│   │   ├── detect.ts       # 选框角/边命中检测
│   │   ├── pointerAction.ts # 按下指针做什么（模式 + 按键 + 修饰键 → 工具/平移/新建 ROI/调整）与对应空闲光标，control.ts 的按下与光标共用
│   │   ├── keyAction.ts    # 按下键盘做什么（按住空格平移 / 裸键快捷键 / 不接管），control.ts 的 onKeyDown 用它分流
│   │   ├── autoMaskCore.ts # 自动涂绿纯函数（背景估计、边缘泛洪、外扩）
│   │   └── subjectMaskCore.ts # 圈选主体纯函数（K-means 颜色模型、碎片清理、填洞）
│   ├── views/              # 视图
│   │   ├── ControlView.vue
│   │   ├── TestPanel.vue    # 识别测试面板：四目标 + 参数 + 结果 + 最近运行
│   │   ├── ColorPanel.vue   # 颜色面板：取色工作区（采样 / 区间 / 预览 / 片段）
│   │   ├── MaskPanel.vue    # 涂绿面板：三种方式 + 统一「应用到图像」
│   │   ├── CalcPanel.vue    # ROI 计算小工具：加减与 rect_move
│   │   ├── ExportPanel.vue  # 导出面板：预览/命名/位置/选项 + 保存结果
│   │   └── SettingsView.vue # 设置面板：画布外观 + 交互 + 高级折叠区
│   └── components/         # 组件
│       ├── ColorBox.vue
│       ├── CopyChip.vue    # 「标签 + 等宽值」的可复制小块
│       ├── ModeBar.vue     # 画布下方模式条：pointer 下 ROI 四数字编辑，其他模式上下文操作
│       ├── ToolRail.vue    # 画布左侧工具轨：模式单选 + ? 帮助浮层
│       ├── ParamRow.vue    # 参数行（中文名 + pipeline 字段名 + 控件）
│       ├── SnippetVersion.vue # 「复制 pipeline 片段」的 v1/v2 版本下拉（写入 CropSettings.pipelineVersion）
│       ├── HistoryStrip.vue
│       ├── RoiEdit.vue
│       ├── SettingsInput.vue
│       ├── SettingsInputNumber.vue
│       ├── SettingsSwitch.vue
│       └── RecoDetail.vue
├── launch/                 # 启动面板应用
│   ├── main.ts             # Vue app 入口 + analyzerBridge 初始化
│   ├── App.vue             # 根组件 (LaunchControlBar + AnalyzerFrame)
│   ├── state.ts            # LaunchHostState
│   ├── ipc.ts              # Typed IPC
│   ├── states/
│   │   └── analyzer.ts     # LaunchAnalyzerBridge (982 行)
│   │                       #   - JSON-RPC 2.0 双向通信
│   │                       #   - 实时事件流 (debounced, 80ms 间隔, 200 批量上限)
│   │                       #   - 快照回放
│   │                       #   - 详情查询 (含缓存图像)
│   │                       #   - 键盘转发
│   └── components/
│       ├── AnalyzerFrame.vue   # iframe 宿主
│       ├── LaunchControlBar.vue # 暂停/停止/断点控制
│       └── InputTask.vue       # 断点任务输入
├── utils/                  # 共享工具
│   ├── ipc.ts              # useIpc() 泛型 composable
│   ├── locale/             # 独立 locale 系统
│   │   ├── index.ts
│   │   ├── locale.zh-cn.ts
│   │   ├── locale.en.ts
│   │   └── locale.d.ts
│   ├── task.ts             # filterCompatibleTasks / summarizeTask / moveKey
│   ├── runtime.ts          # controller 常量占位表与 buildControllerRuntimeBase
│   ├── theme.ts            # useTheme() composable
│   ├── tooltip.ts          # tooltipDisabled ref
│   ├── tools.ts            # debounce()
│   └── base.css            # 基础样式
└── components/             # 跨应用共享组件
    ├── AppTooltip.vue      # 统一 tooltip：停住才显示 + 宽度/对齐收敛
    ├── JsonCode.vue        # Prettier 实时格式化 JSON
    └── task/               # 任务配置面板复用的任务组件（context 注入 IPC/state）
        ├── context.ts      # provideTaskContext / useTaskContext
        ├── TaskOptions.vue # 按选项类型分发
        ├── TaskSelectOption.vue
        ├── TaskCheckboxOption.vue
        ├── TaskInputOption.vue
        ├── TaskInputOptionItem.vue
        ├── TaskSwitchOption.vue
        ├── TaskOptionHeader.vue
        ├── TaskSummaryRow.vue # 侧边栏只读任务行（label + 选项摘要）
        ├── TaskIcon.vue      # 任务/选项 icon（URL、data URL 或经 host 解析的本地资源）
        ├── TaskDescription.vue # PI description：$locale / 文件 / URL + Markdown 渲染与净化
        ├── TaskDescriptionPopover.vue # 信息按钮按需查看说明（长内容可滚动）
        ├── labelCache.ts     # label 翻译缓存（按语言包版本失效；缺失返回空串交给调用方回退 name）
        ├── useCaseLabels.ts  # useLabelMap（任意 id→label 列表）与 useCaseLabels（option case）
        ├── useTaskSummary.ts # 任务选项摘要（翻译 + 取值格式化）
        ├── useTranslatedText.ts # label 的 $locale 解析
        └── LocaleText.vue

test/                       # node --test 单测（纯函数，不依赖 DOM）
├── autoMaskCore.test.ts
├── subjectMaskCore.test.ts
└── task.test.ts
```

## 构建

```
Vite (vite.config.ts)
  ├── control.html → control/
  ├── launch.html  → launch/
  ├── crop.html    → crop/
  ├── task.html    → task/
  └── output: ../../release/webview/
```

## Crop Canvas 渲染调度

Crop Canvas 采用按需渲染：Vue reactive effect 跟踪 `draw()` 读取的图像、视口、选框、设置、主题背景色和识别结果等状态，状态变更后由 `requestAnimationFrame` 合并到下一浏览器帧绘制。画面静止时不重绘；仅获得焦点的轮廓选区虚线动画会连续请求帧。Webview 隐藏时取消待处理帧，恢复可见后主动补绘。

绿色蒙版直接以绿色像素保存在独立 Canvas 中，并通过 `triggerRef()` 通知主 Canvas 失效；主绘制流程直接叠加该 Canvas，避免每帧创建原图尺寸的临时 Canvas。切换图像时会释放旧蒙版及其历史记录。

Crop 的状态模块之间存在循环导入（`image` ↔ `control` 等）。ES 模块按依赖深度优先求值，模块顶层（包括 `watch()` 的 source getter）不能读取尚未求值完的模块，否则会触发 TDZ 报错。需要跨模块联动时，由先求值的一方调用后求值一方导出的函数，例如 `image.ts` 在切换图像时调用 `subjectSelect` / `quickMatch` / `reco` 的 `resetForImageChange`。

`maskApply.ts` 汇总三种绿幕来源：各来源模块只提供 `paintInto(ImageData)`（把自己的绿色写进整图像素），应用时由 `maskApply` 叠加后一次 `imageSt.set`，并记录「撤销应用」快照。它依赖 `visible.ts` 判断绿幕区块是否可见，只被 `canvas.ts` 和组件引用，因此不在状态模块的循环导入链里，模块顶层的 `watch` 可以安全读取其他状态模块。

快速匹配与节点识别的结果都记录了产生它的图像；切换图像或识别期间换图时会丢弃旧结果，避免把旧图的识别框画到新图上。识别框由 `states/drawResult.ts` 驱动的常驻 draw step 绘制：`RecoDetail.vue` 只把候选/勾选集写进 `drawResult`，「在画布上标出」开关只控制该步骤的可见性；收起识别测试区块或切换到设置页不再让画布上的结果框消失。节点试跑支持选择 ROI 来源（节点自身 ROI 或画布选区），选画布选区时把当前 ROI 作为 pipeline_override 传给 `run_recognition`（`nodeRoiSource` 偏好写回 `CropSettings`）。

画布在图像尺寸变化时调用 `fitViewport()` 适应窗口；若图像先于画布布局到达（画布尺寸仍为 0），会等 ResizeObserver 给出尺寸后再适应。

`theme.ts` 将 `--vscode-editor-background` 解析为 Canvas 可直接使用的颜色字符串，并通过 `editorBackgroundColor` ref 共享；主题变化时该 ref 更新并触发 Crop Canvas 重绘。用户不能为 Crop Canvas 单独配置背景色。

## Control Panel 状态同步

Control Panel 将低频变化但可能较大的 `interfaceJson` 与常规 `hostState` 分成 `updateInterface`、`updateState` 两种 IPC 消息。配置修改、服务状态变化等只重发 `hostState`；仅 interface 主文件或 import 变化时才重发合并后的 interface 快照。

Webview 将两份 IPC 数据都视为不可变快照，并使用 `shallowRef` 保存。消息到达时替换整个 `.value` 以触发视图更新，不对 interface、任务配置等嵌套对象创建深层响应式代理。组件不得直接修改快照；所有配置变更通过 IPC 交给 extension host，等待下一份快照回传。文本型任务选项保留 500ms debounce，以合并高频输入产生的配置写入和 state 回传。

任务配置相关状态随 `updateState` 一起下发：`taskConfigs` 是配置摘要（`id/name/order/count`，按 `order` 升序），`activeTaskConfig` 是激活配置 id，`interfaceConfigJson.task` 恒为激活配置任务的镜像。任务配置面板与侧边栏都从这份快照读取任务列表和选项值，并共同订阅 host 的 `interfaceConfigChanged`；任一面板写入后都会经同一事件广播新快照——`config/mse-*.json` 是磁盘真源，`interfaceConfigJson.task` 是内存镜像，不存在第二个任务数据源。

## Tooltip 显示时机与定位

naive-ui 的 `NTooltip` 从 `mouseenter` 起算 `delay`，指针一路扫过按钮时会在到达的同时弹出；tooltip 宽度也没有上限，长文案会把宽度顶满 webview 视口，居中定位后越出面板的部分被 iframe 边缘裁掉。`components/AppTooltip.vue` 因此自己接管这两件事：

- `trigger` 固定为 `manual`，由组件内的定时器驱动 `show`：`mouseenter` 起算，`mousemove` 位移超过 3px 就重新计时，`mouseleave` 清理并隐藏。停顿时长由 `delay` 属性给出（默认 500ms）
- 指针事件通过 `cloneVNode` 克隆 `#trigger` 的 vnode 挂到触发元素上。这里不能用包装组件：naive-ui 的定位指令要求 trigger 的 vnode 根节点是 DOM 元素，多一层组件会让指令落空（Vue 会提示 "Runtime directive used on component with non-element root node"）
- 宽度上限按 `documentElement.clientWidth` 计算（面板宽度的 3/4，封顶 320px），用 `box-sizing: border-box` 让上限包含 popover 自身 padding；定位先试居中，居中会越界时改成贴住空间更大的一侧，并把宽度压到该侧放得下
- 显式传 `placement`（`crop` 的 `ParamRow` 用 `left`）时保留调用方的朝向，只按该方向的可用空间收紧宽度

## Locale 状态

Webview 的 `utils/locale` 使用 Vue `ref` 保存 VS Code locale，并通过 `computed` 选择字典，使 control、launch、crop、task 四个应用在 host state 更新后响应式重绘。其字典只包含浏览器 UI 文案，与 `@nekosu/maa-locale` 没有相同 key；后者的模块级状态面向 extension host 和 CLI，因此不作为 Webview 依赖。完整边界见 [locale-system.md](../../extra/locale-system.md)。

## 依赖关系

### 工作区依赖

| 包                             | 角色                                        |
| ------------------------------ | ------------------------------------------- |
| `@nekosu/maa-types`            | IPC 协议类型                                |
| `@nekosu/maa-pipeline-manager` | 运行时构建与任务摘要（control / task 面板） |

### 外部依赖

| 包                                              | 用途                           |
| ----------------------------------------------- | ------------------------------ |
| `vue` 3.5                                       | UI 框架                        |
| `naive-ui` 2.43                                 | 组件库                         |
| `highlight.js`                                  | 语法高亮                       |
| `@vicons/material`                              | Material Design 图标           |
| `prettier`                                      | JSON 实时格式化 (JsonCode.vue) |
| `buffer`                                        | Buffer polyfill (crop tool)    |
| `marked`                                        | PI description Markdown 渲染   |
| `dompurify`                                     | PI description HTML 净化       |
| `vite` 7.3                                      | 构建工具                       |
| `@vitejs/plugin-vue` + `@vitejs/plugin-vue-jsx` | Vite Vue 支持                  |

## 技术选型

| 选择                        | 理由                                             |
| --------------------------- | ------------------------------------------------ |
| Vue 3 + Composition API     | 响应式 UI，composition API 便于逻辑复用          |
| Naive UI                    | Tree-shaking 友好，内置主题系统适配 VS Code 变量 |
| Vite 多页面构建             | 四个独立应用无需路由，分别打包                   |
| `forward.html` 代理         | 实现 Vite HMR 在 VS Code webview 沙箱中运行      |
| `useIpc()` composable       | 统一的类型安全 IPC 抽象                          |
| `MutationObserver` 主题同步 | 实时响应 VS Code 主题变化                        |
| 按需 Canvas + rAF 调度      | 合并高频交互绘制，静止或隐藏时停止无效重绘       |
| Prettier 在线格式化         | `JsonCode.vue` 实时美化 JSON 显示                |
