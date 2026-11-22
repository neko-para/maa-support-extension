# Types — 技术架构

> ⚠️ 本文档由 AI 生成，主要用于辅助 AI 理解项目。内容可能与实际代码不同步，请注意甄别。

本包遵循 [通用技术约定](../extra/common-tech.md)。通过 tsdown 构建为 ESM（`.mjs` + `.d.mts`）。`@maaxyz/maa-node` 不打包（运行时动态导入，dts 以 `/// <reference>` 注入）。

## 模块架构

```
src/
├── index.ts                  # Re-export barrel
├── logger.ts                 # LogCategory 类型
└── webview/
    ├── base.ts               # 通用协议基类型
    │                         #   HostToWeb<Impl>, WebToHost<Impl>
    │                         #   HostStateBase, ImplType
    ├── control.ts            # Control panel 协议
    │                         #   ControlHostState, ControlHostToWeb,
    │                         #   ControlWebToHost (20+ 命令)
    ├── crop.ts               # Crop tool 协议
    │                         #   CropSettings, CropHostToWeb,
    │                         #   CropWebToHost (10+ 命令)
    ├── launch.ts             # Launch panel 协议
    │                         #   LaunchHostState, LaunchHostToWeb,
    │                         #   LaunchWebToHost (10+ 命令),
    │                         #   RealtimeStartParams, RecoInfo, ActionInfo
    └── task.ts               # Task config panel 协议
                              #   TaskConfigSummary, TaskActionResult,
                              #   TaskHostState, TaskHostToWeb, TaskWebToHost
```

## 协议流

```
┌──────────────────┐                      ┌──────────────────┐
│   extension      │                      │   webview        │
│   (Host)         │                      │   (Vue App)      │
│                  │  HostToWeb ────────→  │                  │
│                  │  ←─────── WebToHost   │                  │
│                  │                      │                  │
│   Control:       │                      │   Control:       │
│   updateState    │  ────────────────→   │   hostState      │
│   updateInterface│  ────────────────→   │   interfaceJson  │
│                  │  ←────────────────   │   selectInterface│
│                  │  ←────────────────   │   launch         │
│                  │                      │                  │
│   Launch:        │                      │   Launch:        │
│   updateState    │  ────────────────→   │   state          │
│   realtimeStart  │  ────────────────→   │   analyzerBridge │
│   notifyStatus   │  ────────────────→   │   controlBar     │
│                  │  ←────────────────   │   requestStop    │
│                  │                      │                  │
│   Crop:          │                      │   Crop:          │
│   updateState    │  ────────────────→   │   settings       │
│   setImage       │  ────────────────→   │   image          │
│                  │  ←────────────────   │   requestOCR     │
│                  │                      │                  │
│   Task:          │                      │   Task:          │
│   updateState    │  ────────────────→   │   hostState      │
│   updateInterface│  ────────────────→   │   interfaceJson  │
│                  │  ←────────────────   │   createConfig   │
│                  │  ←────────────────   │   configTask     │
└──────────────────┘                      └──────────────────┘
```

## Task 与 Control 的职责边界

Control 与 Task 共享 `interfaceConfigJson` 这一份激活配置任务镜像快照，但职责不同：

- **Control**：只读展示任务摘要与配置下拉，提供「执行」「编辑」入口；`taskConfigs` / `activeTaskConfig` 仅用于摘要与切换，不承担任务编辑
- **Task**：承担配置 CRUD/排序/切换与任务增删/清空/排序/选项编辑；所有写操作经 `TaskWebToHost` 发给 host，并等待 `TaskActionResult` 返回结果后刷新快照
- 二者都订阅 host 的 `interfaceConfigChanged`，写入最终落到 `config/mse-*.json`（真源），`interfaceConfigJson.task` 始终是激活配置的镜像，因此侧边栏与任务面板不会出现两份任务状态

## 依赖关系

### 工作区依赖

| 包                             | 角色             |
| ------------------------------ | ---------------- |
| `@nekosu/maa-pipeline-manager` | 运行时类型引用   |
| `@maaxyz/maa-node`             | MAA 原生类型引用 |

### 外部依赖

无。

## 技术选型

| 选择                   | 理由                                      |
| ---------------------- | ----------------------------------------- |
| tsdown 构建 + 发布     | 对外发布，供跨编辑器核心层复用            |
| 可辨识联合             | TypeScript 类型收窄，编译期完整性检查     |
| 泛型协议基类           | 重用内置命令逻辑，避免四个 panel 协议重复 |
| `seq` request-response | 支持异步请求-响应，避免回调地狱           |
