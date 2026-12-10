# 待处理问题

> ⚠️ 本文档由 AI 生成，主要用于辅助 AI 理解项目。内容可能与实际代码不同步，请注意甄别。

以下问题在文档整理过程中发现，按包分类记录，留待后续处理。

## 整体架构

- [x] **TODO-1** — **包划分不合理**: 已确认仓库内只有 extension 消费 `@mse/utils`，并额外核对 MaaEvidenceKit 与 maa-support-sublime 均未使用。日志和 WebviewProvider 已迁入 `@mse/extension/src/utils`，相关第三方依赖由 extension 直接持有，独立 package、workspace 依赖和文档入口已删除；运行行为与类接口保持不变。
- [x] **TODO-2** — **包作用域设计**: `@nekosu/*`（对外发布）和 `@mse/*`（内部专用）两个作用域为有意设计。`@mse/types`、`@mse/maa-server-proto`、`@mse/maa-server` 已迁移至 `@nekosu/*`（`@nekosu/maa-types`、`@nekosu/maa-server-proto`、`@nekosu/maa-server`）并发布，供跨编辑器核心层复用。剩余 `@mse/*` 包（`webview`、`extension`）仍仅限内部使用。已记录到 [common-tech.md](extra/common-tech.md#包作用域)。
- [x] **TODO-3** — **依赖归类**: `@mse/*` 内部包不发布到 npm，依赖全部列为 `devDependencies`，由 extension 或 Vite 的最终构建产物打包。已迁移至 `@nekosu/*` 的包（`maa-types`、`maa-server-proto`、`maa-server`）改按发布包规则归类：运行时依赖放 `dependencies`，`@maaxyz/maa-node` 放 `devDependencies`。已记录到 [common-tech.md](extra/common-tech.md#依赖管理)。
- [x] **TODO-4** — **缺失测试基础设施**: 已建立根 `pnpm test` 递归编排和 CI 测试步骤。Node.js 包优先使用 Node.js 24 内置 `node:test`，测试位于包内 `test/**/*.test.ts` 并纳入类型检查；需要特殊运行时的包保留包级适配。首批测试覆盖 `maa-version-manager` 安装事务。约定已记录到 [common-tech.md](extra/common-tech.md#测试)。
- [x] **TODO-5** — **Webview locale 与 @nekosu/maa-locale 代码重复**: 已确认两套 locale 是有意的运行时边界。Webview 的 164 个 UI key 与 `@nekosu/maa-locale` 的 125 个 host/checker key 无精确交集，且前者依赖 Vue `ref`/`computed` 响应式切换，后者使用适合扩展与 CLI 的模块级状态。仅 `t()` 占位符替换和 `CountBrace` 约十几行模式相同，为此增加公开包与浏览器 UI 的耦合收益不足。结论记录于 [locale-system.md](extra/locale-system.md)。
- [x] **TODO-6** — **基础包版本更新时依赖包需手动升版**: 已新增 `pnpm version-packages`。显式包按 `major`/`minor`/`patch` 或精确稳定版本升版，所有通过运行时 `workspace:*` 依赖它的直接和传递公开包自动升 patch，并按依赖拓扑顺序输出。默认只预览，`--write` 才修改所有相关 manifest。使用方式已记录到 [build-and-publish.md](extra/build-and-publish.md#发布-npm-包nekosu-作用域)。
- [ ] **TODO-50** — **依赖审计残留 5 条告警（上游锁版本）**: `pnpm audit` 剩 1 high + 4 moderate，都不是本项目代码能消除的，且**不使用 `pnpm.overrides`**（越界 major 升级没有上游测试背书，还会成为长期维护负担）：`zod`（`@jimp/types` 锁 `^3.23.8`，补丁要 4.6.6，只校验用户自己选的图片）、`glob`（`@npmcli/package-json` 锁 `^13`，补丁要 14.0.2，而那条 node-gyp 路径本仓库不执行）、`minimatch`（prettier 插件 / eslint 链，补丁要 11.0.1，纯开发期）、`yaml`（vite peer 图，补丁 2.8.3，只解析本仓库自己的配置）。它们随 jimp 升 zod 4、vite 生态跟进后自然消失，届时重跑 `pnpm audit` 复核；其余告警已在 chore(deps) 中处理完（2 critical / 55 high → 0 critical / 1 high）。

## @mse/extension

- [x] **TODO-7** — **无依赖注入**: 已拆分 composition root 与服务注册表。`service/index.ts` 按依赖顺序构造核心服务，并通过零运行时实现依赖的 `service/registry.ts` 逐个立即发布 live binding，再构造 Provider 并按显式顺序执行 `init()`；这样后续服务的构造函数可以安全读取已发布的前置依赖。19 个服务/Provider 不再反向导入 index。当前服务服从 extension 单实例生命周期，完整 DI 容器收益不足，因此保留类型化 registry，并用 TypeScript AST 架构测试固定发布顺序、禁止实现重新导入 composition root 或让 registry 引入运行时实现依赖。
- [x] **TODO-8** — **MaaErrorDelegateImpl 静默吞错误**: 已确认这两个回调属于用户手动执行 MaaExpression 求值，而非后台 pipeline 解析诊断；回调也不含可用于编辑器诊断的文件位置。现在会在单次求值中收集并去重，求值失败时提示具体的阻断任务。`warnCannotFindBaseTask` 不直接提示用户：在 MaaAssistantArknights 官方服资源的 3252 个任务中，有 1463 个合法任务名称包含 `@` 但不存在对应后缀基任务；该回调仅用于从失败详情中排除这种非阻断 miss，避免大量误报。
- [x] **TODO-9** — **硬编码路径假设**: 已确认三处路径均为有意约定，无需配置化：`src/MaaCore` 是可靠的 MaaAssistantArknights 项目标识，`config/maa_pi_config.json` 是插件项目配置的固定路径，工作区根目录的 `maatools.config.mts` 是 maa-tools 的约定配置入口。约定已记录到 extension 技术文档。
- [x] **TODO-10** — **Proxy IPC 无 `then` 处理**: 已确认 extension 和 maa-server 的 IPC Proxy 均需对 `then` 返回 `undefined`，避免被 `await` / Promise 解析误判为 thenable 并发起错误 RPC。这是必要的 Proxy 兼容处理，已记录到 [ipc-architecture.md](extra/ipc-architecture.md#proxy-模式)。
- [x] **TODO-11** — **无自动重连**: 已确认当前采用按需重连：`connectionLost` 清空连接并更新状态，但不立即重启；下一次功能调用进入 `ServerService.ensureServer()` 时会重新启动 maa-server 并建立连接。断线时子进程内的 Maa 实例状态已经丢失，立即重连也无法恢复原任务，因此无需增加后台重试。连接生命周期已记录到 extension 技术文档。
- [x] **TODO-12** — **InterfaceHoverProvider 是 no-op**: 已恢复 interface 本地化引用的悬停内容。历史实现读取 `InterfaceInfo.refs`；locale 解析重构将这些引用迁移到 `InterfaceInfo.layer.extraRefs` 时，旧逻辑被注释但 Provider 仍继续注册。现在按当前索引结构查找 `task.locale`，并复用各语言 resolved value 表格。
- [x] **TODO-13** — **Admin 模式仅 Windows**: 已确认为有意的平台边界。Admin 模式用于 Windows UAC/进程完整性等级；macOS 的系统授权及 Linux 的 udev/用户组权限不应通过插件以 root 启动 maa-server 处理。控制面板在非 Windows 平台不暴露该开关。
- [x] **TODO-14** — **CommandService 职责混杂**: 已确认当前分工是有意的应用层边界：仅由单一领域拥有的命令由对应服务注册（如 NativeService、StatusBarService、PipelineCodeActionsProvider），需要协调多个服务并处理 VS Code UI 的命令集中在 CommandService。核心操作已下沉到 InterfaceService、LaunchService、ServerService 等；继续按命令拆分会分散 UI 编排并加重模块级循环依赖，因此不做机械重构。命令归属约定已记录到 extension 技术文档。
- [x] **TODO-15** — **VSCode 命令命名未统一设计**: 已确认现有命令 ID 是兼容性 API，不为统一外观而重命名：`maa.start` 已用于用户快捷键，`maa.open-crop` 也存在跨扩展调用，改名会破坏现有配置和集成。保留 `maa.*`、`maa.pi.*`、`maa.native.*`、`maa.debug.*`、`maa.private.*` 的历史 ID；新增命令统一使用 kebab-case，并按通用公开、明确领域、内部专用三类选择命名空间。规则已记录到 extension 代码规范。
- [x] **TODO-38** — **OOM 后重启任务无法恢复，只能重启编辑器**: 依据用户日志 `mse.log` 复现并定位。链条是：agent 进程异常退出（日志中 `agentStopped` 与原生 `AgentClient::connect failed to send_and_recv`）后 `setupAgent` 的 `agentStopPromise` 永远不 resolve（debug 会话路径下 `__mse_agent_id` 是 identifier，而 watcher 比较的是 `startDebugSession` 返回的 handle），setup 一直挂到 `agentTimeout` 才失败；失败清理调用 `ipc.stopAgent(handle)`，而 `AgentService.agents` 里的会话记录只在显式 `stopAgent` 时删除，于是 `vscode.debug.stopDebugging()` 打在已终止的会话上，编辑器主线程 `$stopDebugging` 以 `debug session not found` 拒绝；该拒绝作为 `ResponseError` 弹回 maa-server，而那边的 `ipc.stopAgent(...)` 是 floating promise，于是打印裸栈。已修复：两端 dispatcher 用 `Promise.resolve().then().catch()` 收口异步拒绝、`ipc.stopAgent`/`pushNotify` 统一接住拒绝（`stopAgentSilently`）、调试会话终止时按 session id 摘除残留记录、`setupInstance` 失败后 `ServerService.kill()` 重建进程并重试一次（配套让 `RpcManager.kill()` 同步清空 `conn`，否则重试会打在废弃连接上）。剩余加固见 TODO-39。
- [x] **TODO-39** — **agent 生命周期残留①：watcher ID 对齐**: `startDebugSession` 把返回的 handle 写入 `config.__mse_agent_id`（而非 identifier），`onDidTerminateDebugSession` 原样带回后 `setupAgent` 的 watcher 能真正匹配，agent 提前退出时 setup 立即失败而不是空等 `agentTimeout`；`onDidStartDebugSession` 同时按 handle 过滤，并发启动的无关调试会话不再被误认。
- [ ] **TODO-40** — **agent 生命周期与启动失败消息残留②③④⑤⑥**: ②`setupAgent` 失败时 client 的销毁写在 `connectPromise.then(...)` 里，agent 提前退出后仍要等到 `agentTimeout` 才回收 client 与 agent handle（日志证实原生 connect 会 settle，清理本身不会丢失）；改为同步销毁需先验证 maa-node 在 connect 进行中 `destroy()` 的原生安全性；③`setupInst` 开头的"清理上一个实例"读的是 `taskerInst`，但它在成功路径末尾已被置空，正常重启时是死代码，需要改为按面板归属回收 `taskerMap` 中的残留实例（无差别回收会破坏多面板并行）；④admin/UAC 模式下 `ProcessManager.kill()` 只杀得掉 powershell 启动器，提权的 maa-server 不随编辑器退出而结束，需要 pidfile 或进程树回收；⑤`setupAgent` 里 agent 在 `startDebugSession` 响应返回前即终止的窗口：watcher 在拿到 handle 后才注册，`agentStopped` 事件可能在此之前 emit 落空，setup 仍要等 `client.connect()` 在 `agentTimeout` 自行 settle；彻底修复需把 id 的生成与 watcher 注册提前到发起 RPC 之前（如由 maa-server 预生成 id 传入 `startDebugSession`）；⑥`setupInstance` 失败消息未统一走 `t()`：controller 失败在 extension 侧已本地化，maa-server 返回的 key（`init-resource-failed` 等）与 `setupInstanceOnce` catch 路径的原始 `${err}` 直接经 `session.pushMessage`（`OutputEvent`）写入 debug console，用户看到的是未翻译的 key 或裸错误串。

- [x] **TODO-41** — **maa_pi_config.json 无末尾换行**: 扩展写 pi config（`pkgs/extension/src/service/interface.ts`）用 `JSON.stringify(..., null, 4)` 不带 `
`，打开任何含 interface.json 的目录都会生成该文件；用户项目若对 json 跑 `prettier --check` 会变红（本仓库 `pkgs/prettier-plugin-maafw-sort/test/interface/` fixture 即复现）。已修复：写入时补 `
`，旧文件在下次配置变更写入时自愈。仓库侧 `**/config/maa_pi_config.json` gitignore 保留（运行时状态不应入库）。

- [ ] **TODO-60** — **多窗口并发写任务配置无锁**: `config/mse-*.json` 的读写没有文件锁，也没有跨窗口协调；两个 VS Code 窗口打开同一 interface 项目时，各自的 host 会同时写配置文件和 `maa_pi_config.json.task` 镜像，可能互相覆盖。当前建议约定同一项目只开一个窗口编辑任务配置；后续如需加固，可按文件 mtime/版本检测冲突并提示。

## @mse/webview

- [x] **TODO-16** — **独立的 locale 系统**: 与 TODO-5 是同一问题，已合并审查。Webview 字典只服务浏览器端 Vue UI，`@nekosu/maa-locale` 字典服务 extension host、pipeline-manager 和 checker；两者没有需要同步的相同 key，因此保留独立字典和状态模型。
- [x] **TODO-17** — **模拟 `globalThis.maa`**: 已移除 control panel 对 `globalThis.maa` 的 Proxy 修改。`buildControllerRuntime()` 现在支持显式注入其依赖的三组 MaaFramework 常量；Webview 使用完整、受类型检查的占位常量表完成配置完整性检查，真实启动仍由 extension host 使用原生常量重建 runtime。未来新增常量依赖时会产生类型错误，不再被“任意属性均返回 `'0'`”静默掩盖。
- [x] **TODO-18** — **全量 State 同步性能问题**: 已确认 `interfaceJson` 自 2026-03 的配置格式重构起便通过独立的 `updateInterface` 消息同步，配置修改和常规服务状态变化只发送较小的 `hostState`；仅 interface 或 import 变化时重发合并后的 interface，无需为低频的文件全量 parse 引入增量协议。Webview 现使用 `shallowRef` 保存两份不可变 IPC 快照，替换整体时触发更新，但不再为 interface 和任务配置创建深层响应式代理。文本型任务选项继续以 500ms debounce 合并高频配置写入。
- [x] **TODO-19** — **immer 依赖未实际使用**: 已确认代码中没有 `immer` 引用，现已从 Webview 依赖及技术文档中移除。
- [ ] **TODO-51** — **Tooltip 只能鼠标悬停触发**: `components/AppTooltip.vue` 只挂 `mouseenter`/`mousemove`/`mouseleave`，没有 `focusin`，也没有 Escape 关闭，键盘用户看不到任何提示（57 处调用，覆盖 18 个文件）。下一步：先补聚焦显示与 Escape 关闭，满足 WCAG 1.4.13 的「可关闭/可悬停/可持久」；`interestfor` + `popover="hint"` 需要 Chromium 149，高于当前基线，暂不动。另有约 70 处 `n-popover trigger="hover"` 属同一问题，需单独审键盘可达性，不与本条合做。
- [ ] **TODO-52** — **IPC 监听器不校验消息来源**: `utils/ipc.ts` 的 `window.addEventListener('message')` 既不比对 `event.source` 也不比对 `origin`，而 launch 面板的 analyzer `<iframe>` 加载的是用户填写的 URL，该页面可以直接向父窗口发消息，伪造 `__updateBodyClass`、带任意 `seq` 的 `__response` 或任意 host 指令；两处 `JSON.parse(event.data)` 也没有 try/catch，一条坏消息就会让监听器抛异常、后续处理中断（dev 模式下表现为 HMR 中转失联）。下一步：只接受父窗口来源，解析包 try/catch 并校验 `builtin`/`command` 形状，`extension/src/utils/webview/forward.html` 同样处理。`launch/states/analyzer.ts` 已有 `event.source` 校验，不受影响。
- [ ] **TODO-53** — **postMessage 用通配 targetOrigin**: 5 处 `postMessage(..., '*')`——`utils/ipc.ts`（dev 父窗口）、`launch/states/analyzer.ts` 两处（发给用户配置的 analyzer URL）、`forward.html` 两处。下一步：analyzer 两处钉到该 URL 的 origin，并在 `handleWindowMessage` 校验 `event.origin`；`Origin` API 需要 Chrome 145（基线 142 不可用），改用 `new URL(...).origin` 比较。
- [ ] **TODO-54** — **CSP 放行 `'unsafe-eval'` 且缺关键指令**: `extension/src/utils/webview/data.ts` 的 cspMeta 含 `script-src 'unsafe-eval'`，缺 `object-src`/`base-uri`/`form-action`。已核实构建产物 `release/webview/assets/*.js` 中 `new Function(` 与 `eval(` 均出现 0 次，生产构建大概率不需要 `unsafe-eval`（dev 的 Vite HMR 另论）。下一步：按环境拆分 CSP，prod 去掉 `unsafe-eval` 并补齐上述指令；`frame-src` 保持现状（analyzer URL 用户可填，无法静态收敛）。改完须跑一次打包版本确认无 CSP 报错。
- [ ] **TODO-55** — **webview 入口缺 doctype 与 lang**: `control.html`/`crop.html`/`launch.html`/`task.html` 均以 `<html>` 开头，构建产物同样如此，四个 webview 因此都在怪异模式下渲染（`document.compatMode` 为 `BackCompat`）；`lang` 缺失也不满足 WCAG 3.1.1。下一步：补 `<!doctype html>` 与 `lang`，但**须单独一个提交并做四个 webview 的视觉回归**——标准模式下百分比高度解析会收紧，launch 面板 `.launch-root(100vh)` → `n-card(100%)` → `n-flex(100%)` → `.analyzer-iframe(100%)` 这条链最可能塌陷。
- [ ] **TODO-56** — **折叠面板内容无法被页内查找命中**: `crop/views/SettingsView.vue` 用 `n-collapse`，收起态是 `display: none`，浏览器 Ctrl+F 找不到「高级」区块里的文字，互斥也靠 JS。下一步：改成 `<details name>`，收起态用 `content-visibility: hidden`（`::details-content` 已 Baseline）保持可搜索。仅此一处，成本低。
- [ ] **TODO-57** — **用 JS 滚动条组件代替原生 CSS**: 4 处 `n-scrollbar`（`crop/App.vue` 两处、`control/App.vue`、`components/JsonCode.vue`）用 JS 实现滚动条，而 `scrollbar-color`/`scrollbar-width` 已是 Baseline（Chrome 121）。下一步：换 `overflow: auto` + 这两个属性，收益是少一层 JS 与更跟手的滚动；视觉可能有细微差异，优先级低于 TODO-51/52。
- [ ] **TODO-58** — **平台 API 与类型卫生**: ①`utils/ipc.ts` 用已废弃的 `event.keyCode`，改 `event.key` + 修饰键；②同文件 5 处 `document.execCommand(...)` 是 dev 模式按键模拟，**保留不动**，删掉可能让 dev 里粘贴/撤销失效；③`utils/theme.ts` 与 `utils/tools.ts` 的 `NodeJS.Timeout` 改 `ReturnType<typeof setTimeout>`；④`100vh`/`100vw` 共 4 处，桌面 webview 无移动端地址栏，改 `dvh`/`dvw` 收益接近 0，**记为不做**；⑤`control/components/LocaleText.vue` 的 `v-html` 内容全部来自可信字典，**暂不动**（Sanitizer `setHTML()` 需要 Chrome 146，高于基线）。
- [ ] **TODO-59** — **JsonCode 在主线程跑 Prettier**: `components/JsonCode.vue` 每次 `code` 变化都调 `prettier.format()` 解析+打印，大 interface JSON 上可能是长任务（尚未测量）；该 chunk 已达 718 KB。下一步：先在 ControllerView 用真实 interface 压测，确认单次耗时是否超 50ms 再决定——选项是 `scheduler.yield()` 分片、节流，或把格式化挪到扩展宿主侧（可同时消掉 718 KB）。属独立议题，不与 TODO-55~57 混做。

## @nekosu/maa-server-proto

- [x] **TODO-20** — **包名与实现不匹配**: `declares.ts` 导出了 `vscode-jsonrpc` 的 `NotificationType` / `RequestType` 实例。已确认接受 `vscode-jsonrpc` 作为协议定义的合理依赖——RPC channel 常量需要这些实例确保两端消息名称一致，拆分到独立传输层包收益有限。

## @nekosu/maa-locale

- [x] **TODO-21** — **设计失误——版本语义不清**: 已明确 locale 的 SemVer 契约：纯翻译修订升 patch，新增 key/语言升 minor，删除或重命名 key、删除语言、改变占位参数契约升 major；最终本地化文本不作为机器可解析的稳定 API。`version-packages` 已验证会为所有使用精确版本的公开运行时消费者传播最低 patch 升版，更高级别的依赖方 API 变化需显式声明。新增包级测试校验中英文字典 key 与占位编号集合一致。

## @nekosu/maa-pipeline-manager

- [x] **TODO-22** — **Node.js API 耦合**: 已明确为双入口运行时边界，而非让文件编排层伪装成通用浏览器模块。主入口的 Bundle/InterfaceBundle 建模真实目录树，有意依赖 `node:path`、`node:events`、Node 事件循环及 chokidar；loader/watcher 接口只替换 Node host 内的内容与事件来源。Webview 实际只使用无 I/O 的 `./logic` 子路径，该入口已实测可在无 Node polyfill 时以 browser platform 打包，并新增包级构建测试防止未来越界依赖。
- [x] **TODO-23** — **已知罕见 Bug——文件被删除**: 已确认与 watcher 或插件/checker 并发无关。根因是 MaaFramework 所依赖的日志组件存在轮转清理缺陷：当 `maa.Global.log_dir` 指向工作区或包含业务图片的上级目录时，会递归删除其中较旧的 PNG。现已让 checker 和 extension 始终使用独立的 `debug/` 日志目录，并将上传图片放在单独的 `storage/fixed/`，使日志轮转无法触及工作区和业务图片。
- [x] **TODO-24** — **事件驱动导致 checker 使用困难**: checker 目前只复用 chokidar 的初始扫描与 `ready` 边界，诊断完成后会立即关闭 watcher，并不提供文件变化后的持续重检。已实作一次性 snapshot 扫描并在 M9A、MaaEnd 上对比：输出逐字一致，但最佳 snapshot 中位耗时仍由 4.874/6.298 秒增至 5.130/6.816 秒。因此撤销 snapshot 实现，保留 chokidar 的成熟递归扫描，结论记录于 `maa-pipeline-manager` 和 `maa-tools` 技术文档。
- [x] **TODO-25** — **自定义解析器局限性**: 已修复 `InterfaceBundle` 在主 interface 和 import interface 解析时遗漏 `ParserConfig` 的问题，`pipeline_override` 现可调用自定义 reco/action parser。后半项经核对已不符合当前实现：自定义引用虽使用独立的 `task.custom_*` 判别类型保留名称、来源和缺失策略，但与标准引用共同存入 `TaskInfo.refs`，并参与 Layer 合并、诊断和语言功能，不是隔离的 AST 产物。
- [x] **TODO-26** — **格式切换实验性功能**: 已移除 extension 中调用 `toggleMode()` 的 V1/V2 格式转换 Code Action，避免整任务重写静默丢失 JSONC 注释。MaaFramework 官方文档说明 V2 自 v4.4 起同时兼容 V1，两种格式无需统一迁移；原条目中“官方推荐其他方法迁移”的说法没有对应依据。`LayerInfo.toggleMode()` 作为已公开 API 暂时保留并标记弃用，后续源码保真转换必须由持有原始文档的调用方执行局部编辑。
- [x] **TODO-27** — **jsonc-parser 父指针剥离**: `shrinkParent()` 使用 `delete` 操作修改 `readonly` 属性。已确认是预期行为——AST 在多处缓存，剥离 parent 指针优化内存占用。代码不依赖 parent 指针，`deepWriteable` 断言是必要的实现手段。
- [x] **TODO-28** — **`buildTree` 丢失位置信息**: 从 jsonc-parser AST 重建纯 JS 对象时丢失了位置/偏移信息。已确认是有意设计——`buildTree` 用于求值/合并/存储上下文，生成轻量 plain object；诊断走原始 AST Node（保留位置）。两者分工明确。
- [ ] **TODO-37** — **Portal 截图源未实现**: 协议 3.3 的 `pipewire_source` 允许 `Portal`（显示器捕获），且 2.4 明确“MaaFramework 不负责 Screencast Portal 的处理，Client 需要自行实现”。本项目有意不实现该分支：`buildControllerRuntime` 在构建 runtime 阶段即返回错误（文案 key `maa.pi.error.linux-portal-unsupported`），maa-server 侧另有兜底拒绝。当前 workaround 是改用 `Gamescope` 或换用支持 Portal 的 Client。MaaFramework 侧的接入点是 `maa.LinuxController.create_portal_helper()`：`open_stream()` 授权后取 `pipewire_fd` / `pipewire_node_id` 注入 `pw_socket_fd` / `pw_node_id`，`persist` / `restore_token` 可用于免重复授权。

## Crop Tool（@mse/webview/src/crop + host）

2026-11-08 面板重构（六标签 + 悬浮窗）完成后从计划文档收敛的剩余项。原始计划文档 `docs/plans/20261104-*` 已随重构完成删除，此处为摘编。

- [ ] **TODO-42** — **Crop D 阶段：节点参数编辑与 MPE 联动**: `OpenCropPayload` 扩展 `{node, file, roi, recognition}` + pipeline CodeLens「试跑识别」打开即预填；结果 → 节点定义跳转（`revealNode {file, offset}`，复用 `showReferences` 模式）；与 MaaPipelineEditor 协商 `mpe:patchNodeField` 细粒度回写（当前只能整份 `mpe:loadPipeline` 重载），先做「diff 预览 + 确认」不自动保存。阻塞点：MPE 协议协商为外部依赖。
- [ ] **TODO-43** — **Crop 识别参数预设**: 最近运行回填已实现（`runHistory`），但「命名参数预设」（存多组常用阈值/method 一键切换）未做。原计划 B4 后半。
- [ ] **TODO-44** — **Crop ROI A/B 槽位可视化**: 现 CalcPanel 是纯数字加减；调研建议升级为画布可抓取的 A/B 双槽位 + Δ 实时计算 + `target`/`target_offset` 片段复制 + 扩展量可调（MFAToolsPlus `LiveViewRoiSelectionType` 三槽模式）。原 research B3。
- [ ] **TODO-45** — **Crop 多区间颜色编辑**: 现取色只产出单一 lower/upper；HSV 跨 0 应能拆成两行区间可增删（MFAToolsPlus `RgbUpperRows` 模式）。原 research B2 后半。
- [x] **TODO-46** — **Crop 识别结果浏览器**: server 侧把 `draws` 剥掉了；按需拉取 draw 图 + detail 列表做弹窗浏览（需 `debug_mode` 开启）。价值中等，放结果区「原始 JSON」旁。原 research B4。**结论：弃**——`requestRecognition` 只跑识别不出动作，draw 就是候选框/分数，与 detail 列表信息重复。
- [ ] **TODO-47** — **Crop 实时取景模式**: `requestScreencap` + 帧调度（busy/skipped/superseded、页面隐藏暂停、连续失败断开），默认关闭；推荐「按需快照 + 冻结帧」而非 30fps base64 帧流。原 research 批次 2-5。
- [x] **TODO-48** — **Crop `appliedFrom` 单槽位快照**: 已改为 `appliedStack`（上限 5 条），每条带 `greenMaskBefore` 联动值，连续应用可逐层撤销；MaskPanel 显示层数。剩余：「附带绿幕导出」选项需要 host/IPC 图像合成，暂缓。
- [x] **TODO-49** — **Crop a11y 与输入补齐**: 工具轨/模式条 `role=toolbar` + `aria-*`、测试结果 `aria-live`、上传过滤放开到 png/jpg/jpeg/webp/bmp/gif、Ctrl+V 粘贴图片、方向键微调 ROI（`window` 级 keydown 已带 editable 保护，1px/步 Shift×10，无需画布 focusable）。

## @nekosu/maa-tasker

- [x] **TODO-29** — **`applyParentToTask` 字符串拼接**: parent 前缀通过原始字符串拼接。已确认是模拟 MAA 内核行为——代码注释 "这就是 MAA" 即说明这是有意还原 MAA 的解析逻辑。

## @nekosu/maa-tools

- [x] **TODO-30** — **devDependency 作为 fallback**: 已确认从 `pkg.devDependencies['@maaxyz/maa-node']` 读取默认版本是有意设计，使运行时下载版本与编译/类型检查版本保持单一来源，避免额外常量发生漂移。
- [x] **TODO-31** — **workerpool 缓存抖动**: 原实现已先排序 controller/resource，相同组合通常连续，因此原条目所述的同键频繁抖动并不准确；实际缺口是名称拼接键可能碰撞，且不同组合解析出相同有序资源路径时仍会重复建池。现改为先生成稳定结果槽位，再按完整有序资源路径列表的结构键合并执行计划；每个唯一路径组只创建一个 pool，结束或异常时立即释放，最终报告仍保持 controller/resource 排序。

## @nekosu/maa-version-manager

- [x] **TODO-32** — **可变 registry 状态**: 保留可写 `registry` 以兼容调用方，但远程查询和安装会在首次 `await` 前捕获操作级快照；一次安装的主包与平台二进制包使用同一来源，运行中的操作不受并发切换影响。构造函数支持注入初始 registry，extension 和 maa-tools 均在创建 manager 时传入；同时修复 extension 只更新界面侧镜像状态、实际下载器仍使用默认 npm 的问题。
- [x] **TODO-33** — **`fs.rename()` 跨设备风险**: 安装 staging 已移到 `install/` 目录内，最终 `rename()` 始终在同一文件系统中完成。同时修复了异常时不释放锁、遗留半成品及下次误判已安装的问题；现在会验证两个包与时间戳、失败回滚并在 `finally` 中释放锁。
- [x] **TODO-34** — **pacote 进度限制**: 已确认这是当前依赖的能力边界。`prepare()` 的 `progress` API 明确提供阶段事件而非下载百分比，限制已记录到 maa-version-manager 产品文档。（2026-12：已移除 pacote，改用内置 `fetch` + `tar@8`，`progress` 仍为阶段事件、无下载百分比。）

## @nekosu/prettier-plugin-maafw-sort

- [x] **TODO-35** — **生产环境 console.log**: 已移除 `parser.ts` 中 Pipeline/Interface 模式匹配时的调试输出，Prettier 格式化不再产生这两条额外控制台信息。

## @nekosu/simple-parser

- [x] **TODO-36** — **JS/TS 混合**: 核心运行时是纯 JavaScript（`impl.js`），源自另一个独立的 parser 库。由于 JS 中存在过多 hack，TS 和 JS 有意保持隔离。类型安全通过手写 `.d.ts` 和 TypeScript facade 层的类型体操提供。类型声明与运行时可能漂移。

## 代码风格冲突

经确认，项目中以下差异均为有意设计，非冲突：

- `simple-parser` 的 JS/TS 混合 — 有意隔离，源自独立项目
- Webview 独立 locale 系统 — 已确认历史遗留问题，记录在上方 `@nekosu/maa-locale` 条目中

若后续发现更多真正的风格冲突，以项目中最常见的规则为准（`tsdown` 构建、Prettier 配置、ESLint 规则）。
