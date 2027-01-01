import assert from 'node:assert/strict'
import * as fs from 'node:fs/promises'
import test from 'node:test'

// 这些服务依赖 vscode 模块，无法在测试进程中导入，因此按源码约定断言（与 process.test.ts 一致）。
const read = (rel: string) => fs.readFile(new URL(rel, import.meta.url), 'utf8')

const agentSource = await read('../src/service/agent.ts')
const serverSource = await read('../src/service/server.ts')
const launchSource = await read('../src/service/launch.ts')
const launchPanelSource = await read('../src/service/webview/launch.ts')
const cropSource = await read('../src/service/webview/crop.ts')
const rpcSource = await read('../src/service/utils/rpc.ts')
const maaServerMaaSource = await read('../../maa-server/src/maa.ts')
const maaServerAgentSource = await read('../../maa-server/src/agent.ts')

test('IPC dispatcher 收口 handler 的异步拒绝', () => {
  // maa-server 侧同一约定由 pkgs/maa-server/test/ipc.test.ts 行为级验证
  assert.match(serverSource, /Promise\.resolve\(\)\s*\.then\(/, 'dispatcher 未接住异步拒绝')
  assert.match(serverSource, /\.catch\(err => \{/, 'dispatcher 未记录 handler 失败')
})

test('清理类 IPC 调用不再产生未捕获拒绝', () => {
  // 除 stopAgentSilently 自身外，不得存在裸的 ipc.stopAgent(...) 调用；
  // stopAgentSilently 收口在 maa-server 的 agent.ts（maa.ts 只引用）
  assert.equal((maaServerAgentSource.match(/ipc\.stopAgent\(/g) ?? []).length, 1)
  assert.equal((maaServerMaaSource.match(/ipc\.stopAgent\(/g) ?? []).length, 0)
  assert.match(maaServerAgentSource, /function stopAgentSilently\(id: string\)/)
  assert.match(maaServerAgentSource, /\.catch\(err => \{\s*\n\s*logger\.warn\(`stopAgent/)

  // 两个 tasker sink 的 pushNotify 都必须接住拒绝
  assert.equal(
    (
      maaServerMaaSource.match(/await ipc\.pushNotify\(handle, msg\)\n\s*\} catch \(err\) \{/g) ??
      []
    ).length,
    2
  )
})

test('调试会话终止后摘除残留 agent 记录', () => {
  assert.match(agentSource, /this\.reapDebugSession\(event\)/)
  assert.match(agentSource, /private reapDebugSession\(session: vscode\.DebugSession\)/)
  assert.match(agentSource, /info\.session\.id === session\.id/)
})

test('调试会话 handle 写入配置并按 handle 过滤启动监听', () => {
  // 必须是 handle 而非 identifier：onDidTerminateDebugSession 原样带回，
  // setupAgent 的 watcher 以 startDebugSession 的返回值匹配
  assert.doesNotMatch(agentSource, /config\.__mse_agent_id = identifier/)
  assert.match(agentSource, /const id = v4\(\)\n\s*config\.__mse_agent_id = id/)
  assert.match(agentSource, /s\.configuration\.__mse_agent_id === id/)
})

test('stopAgent 与 agentStopped 失败降级为日志', () => {
  assert.match(agentSource, /logger\.warn\(`stop agent \$\{id\} failed: \$\{err\}`\)/)
  assert.match(agentSource, /logger\.warn\(`notify agentStopped \$\{id\} failed: \$\{err\}`\)/)
})

test('重建窗口内 agentStopped 不拉起新 server', () => {
  // kill() 重建期间 stopAll 的 terminate 事件会异步到达：若此时 ensureServer() 并发拉起
  // 第二个 maa-server，ensureConnection 开头会杀掉重试刚启动的进程，重试以 ipc error 假失败
  assert.match(agentSource, /if \(!serverService\.rpc\.conn\) \{\s*\n\s*return\s*\n\s*\}/)
})

test('setupInstance 失败后重建 maa-server 并重试一次', () => {
  assert.match(launchSource, /private async setupInstanceOnce/)
  assert.equal((launchSource.match(/this\.setupInstanceOnce\(runtime\)/g) ?? []).length, 2)
  assert.match(launchSource, /logger\.warn\(`setup instance failed: \$\{first\[1\]\}/)
  assert.match(launchSource, /serverService\.kill\(\)/)
})

test('调试停止覆盖面板初始化，停止后不再提交同一批次的任务', () => {
  const panelStart = launchSource.indexOf('const panel = new WebviewLaunchPanel(')
  const init = launchSource.indexOf('await panel.init()', panelStart)
  assert.ok(panelStart >= 0 && init > panelStart)
  assert.match(
    launchSource.slice(panelStart, init),
    /session\.handleTerminate = async \(\) => \{\s*await panel\.stop\(\)/
  )
  assert.match(
    launchSource.slice(init),
    /for \(const task of [^\n]+\) \{\s*if \(panel\.stopped\) \{\s*break\s*\}\s*session\.pushMessage/
  )
})

test('主动停止的会话只在 postStop 返回后结束', () => {
  const stopAt = launchPanelSource.indexOf('async stop() {')
  const finishAt = launchPanelSource.indexOf('finish() {', stopAt)
  const finishEnd = launchPanelSource.indexOf('async pushNotify(', finishAt)
  assert.ok(stopAt >= 0 && finishAt > stopAt && finishEnd > finishAt)
  const stopBody = launchPanelSource.slice(stopAt, finishAt)
  const finishBody = launchPanelSource.slice(finishAt, finishEnd)

  // 重复停止和批次收尾都不能抢先结束会话，否则 webview 会丢弃当前任务的结束事件
  assert.match(stopBody, /if \(this\.stopped\) \{\s*return\s*\}/)
  assert.match(finishBody, /if \(this\.stopped\) \{\s*return\s*\}/)
  assert.equal((stopBody.match(/pushRealtimeEnd\(/g) ?? []).length, 1)
  assert.match(
    stopBody,
    /await this\.ipc\.postStop\([\s\S]*finally \{\s*this\.pushRealtimeEnd\('stopped'\)/
  )
})

test('RpcManager.kill 同步清空连接，重建后可立即重连', () => {
  assert.match(rpcSource, /this\.conn = undefined/)
})

test('识别前先释放变更前的快速识别会话', () => {
  // 变更事件到点击之间有一个合并窗口；只靠定时器释放会让本次识别仍命中旧资源缓存。
  // 脏标记必须在 requestReco 里等释放完成后再调 performReco。
  assert.match(cropSource, /let recoSessionDirty = false/)
  const recoCase = cropSource.slice(cropSource.indexOf("case 'requestReco'"))
  const releaseAt = recoCase.indexOf('await releaseRecoSession(ipc)')
  const performAt = recoCase.indexOf('.performReco(')
  assert.ok(releaseAt > 0, 'requestReco 没有在识别前释放旧会话')
  assert.ok(performAt > releaseAt, '释放必须在 performReco 之前完成')
  // 释放失败时缓存仍是旧定义：不能拿旧 pipeline/模板继续识别，直接报 IPC 失败
  assert.match(
    recoCase,
    /recoSessionDirty && !\(await releaseRecoSession\(ipc\)\)/,
    '释放失败时仍会继续识别'
  )
})
