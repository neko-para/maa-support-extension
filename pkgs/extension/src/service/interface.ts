import * as fs from 'fs/promises'
import { existsSync } from 'node:fs'
import * as path from 'node:path'
import semVerCompare from 'semver/functions/compare.js'
import { v4 } from 'uuid'
import * as vscode from 'vscode'

import { t } from '@nekosu/maa-locale'
import type {
  AgentConfig,
  AgentRuntime,
  ControllerRuntime,
  InterfaceConfig,
  InterfaceRuntime
} from '@nekosu/maa-pipeline-manager'
import {
  type Interface,
  InterfaceBundle,
  buildControllerRuntime,
  buildResourceRuntime,
  buildTaskRuntime
} from '@nekosu/maa-pipeline-manager'
import type { TaskActionResult } from '@nekosu/maa-types'

import { MaaErrorDelegateImpl } from '../utils/eval'
import { isMaaAssistantArknights } from '../utils/fs'
import { logger } from '../utils/logger'
import { BaseService } from './context'
import {
  iosControllerMinimumMaaVersion,
  linuxControllerMinimumMaaVersion,
  macosControllerMinimumMaaVersion
} from './native'
import {
  diagnosticService,
  nativeService,
  rootService,
  serverService,
  stateService
} from './registry'
import {
  type TaskConfigEntry,
  applyTaskConfigOrder,
  createTaskConfigEntry,
  deleteTaskConfigEntry,
  ensureUniqueTaskKeys,
  loadTaskConfigsFromDir,
  sortTaskConfigEntries,
  writeTaskConfigEntry
} from './taskConfig'
import { VscodeContentLoader, VscodeContentWatcher } from './utils/content'

export class InterfaceService extends BaseService {
  interfaceBundle?: InterfaceBundle
  interfaceConfigJson: InterfaceConfig
  taskConfigs: TaskConfigEntry[] = []
  taskConfigLoadErrors: string[] = []
  activeTaskConfigId?: string
  /** interface 语言包加载完成次数，供 webview 重试 $locale 翻译 */
  localeVersion = 0
  private interfaceLoad: Promise<void> = Promise.resolve()
  readonly evalErrorDelegate = new MaaErrorDelegateImpl()

  get activeTaskConfig() {
    return this.taskConfigs.find(entry => entry.id === this.activeTaskConfigId)
  }

  private get taskConfigDir(): string | null {
    const root = rootService.activeResource
    return root ? path.join(root.dirUri.fsPath, 'config') : null
  }

  get interfaceJson(): Interface {
    if (!this.interfaceBundle?.content.object) {
      return {}
    }

    const final = structuredClone(this.interfaceBundle.content.object)
    final.task = final.task ?? []
    final.option = final.option ?? {}
    final.preset = final.preset ?? []
    final.group = final.group ?? []
    for (const imp of this.interfaceBundle.imports) {
      if (imp.object) {
        if (imp.object.task) {
          final.task.push(...imp.object.task)
        }
        if (imp.object.option) {
          Object.assign(final.option, imp.object.option)
        }
        if (imp.object.preset) {
          final.preset.push(...imp.object.preset)
        }
        if (imp.object.group) {
          // 与 PI 合并规则一致：按 name 去重，保留先出现的项
          for (const item of imp.object.group) {
            if (!final.group.find(group => group.name === item.name)) {
              final.group.push(item)
            }
          }
        }
      }
    }
    return final
  }

  get resourcePaths(): vscode.Uri[] {
    return (
      this.interfaceBundle?.paths.map(dir =>
        vscode.Uri.file(path.join(this.interfaceBundle!.root, dir))
      ) ?? []
    )
  }

  watchInterface?: vscode.Disposable

  interfaceChanged: vscode.EventEmitter<void> = new vscode.EventEmitter()
  get onInterfaceChanged() {
    return this.interfaceChanged.event
  }

  interfaceImportChanged: vscode.EventEmitter<void> = new vscode.EventEmitter()
  get onInterfaceImportChanged() {
    return this.interfaceImportChanged.event
  }

  interfaceConfigChanged: vscode.EventEmitter<void> = new vscode.EventEmitter()
  get onInterfaceConfigChanged() {
    return this.interfaceConfigChanged.event
  }

  resourceChanged: vscode.EventEmitter<void> = new vscode.EventEmitter()
  get onResourceChanged() {
    return this.resourceChanged.event
  }

  pipelineChanged: vscode.EventEmitter<void> = new vscode.EventEmitter()
  get onPipelineChanged() {
    return this.pipelineChanged.event
  }

  localeChanged: vscode.EventEmitter<void> = new vscode.EventEmitter()
  get onLocaleChanged() {
    return this.localeChanged.event
  }

  constructor() {
    super()
    console.log('construct InterfaceService')

    this.interfaceConfigJson = {}

    this.defer = this.interfaceChanged
    this.defer = this.interfaceImportChanged
    this.defer = this.interfaceConfigChanged
    this.defer = this.resourceChanged
    this.defer = this.pipelineChanged
    this.defer = this.localeChanged
    this.defer = this.onLocaleChanged(() => {
      this.localeVersion += 1
    })

    this.defer = {
      dispose: () => {
        this.watchInterface?.dispose()
      }
    }

    this.defer = rootService.onActiveResourceChanged(() => {
      this.interfaceLoad = this.loadInterface()
    })

    this.defer = rootService.onConfigChanged(() => {
      this.interfaceBundle?.updateParser(rootService.config?.parser)
    })

    this.defer = this.onInterfaceChanged(() => {
      this.updateResource()
      diagnosticService.scanner.scheduleFlush()
    })

    this.defer = this.onInterfaceConfigChanged(() => {
      this.updateResource()
    })

    this.defer = this.onPipelineChanged(() => {
      diagnosticService.scanner.scheduleFlush()
    })
  }

  async init() {
    console.log('init InterfaceService')
  }

  async waitForLoad() {
    await this.interfaceLoad
  }

  async loadInterface() {
    this.interfaceBundle?.stop()

    this.interfaceBundle = undefined
    this.interfaceConfigJson = {}
    this.taskConfigs = []
    this.taskConfigLoadErrors = []
    this.activeTaskConfigId = undefined

    const root = rootService.activeResource
    if (!root) {
      return
    }

    this.interfaceBundle = new InterfaceBundle(
      new VscodeContentLoader(),
      new VscodeContentWatcher(),
      isMaaAssistantArknights,
      root.dirUri.fsPath,
      path.basename(root.interfaceUri.fsPath),
      rootService.config?.parser
    )
    this.evalErrorDelegate.reset()
    this.interfaceBundle.evalErrorDelegate = this.evalErrorDelegate
    this.interfaceBundle.on('interfaceChanged', () => {
      this.interfaceChanged.fire()
    })
    this.interfaceBundle.on('importChanged', () => {
      this.interfaceImportChanged.fire()
    })
    this.interfaceBundle.on('slaveInterfaceChanged', () => {
      this.interfaceChanged.fire()
    })
    this.interfaceBundle.on('bundleReloaded', () => {
      this.resourceChanged.fire()
    })
    this.interfaceBundle.on('pipelineChanged', () => {
      this.pipelineChanged.fire()
    })
    this.interfaceBundle.on('localeChanged', () => {
      this.localeChanged.fire()
    })
    await this.interfaceBundle.load()

    try {
      this.interfaceConfigJson = JSON.parse(await fs.readFile(root.configUri.fsPath, 'utf8'))
    } catch {
      this.interfaceConfigJson = {}
    }

    const fixCfg = this.fixConfig()
    if (fixCfg) {
      await this.reduceConfig(fixCfg)
    } else {
      this.interfaceConfigChanged.fire()
    }

    await this.loadTaskConfigs()
  }

  /** 加载 `config/mse-*.json`；MAA 模式保持现状，不创建/镜像任何任务配置 */
  async loadTaskConfigs() {
    this.taskConfigs = []
    this.taskConfigLoadErrors = []
    this.activeTaskConfigId = undefined
    const dir = this.taskConfigDir
    if (!dir || isMaaAssistantArknights) {
      return
    }

    let loaded = await loadTaskConfigsFromDir(dir)
    this.taskConfigLoadErrors = loaded.failed
    if (loaded.failed.length > 0) {
      logger.warn(`skip invalid task config files: ${loaded.failed.join(', ')}`)
    }
    if (loaded.entries.length === 0) {
      const entry = createTaskConfigEntry(t('maa.task.config.default-config-name'), 0)
      try {
        await writeTaskConfigEntry(dir, entry)
        loaded = { entries: [entry], failed: loaded.failed, dirty: [] }
      } catch (err) {
        logger.error(`create default task config failed: ${err}`)
        return
      }
    }

    const changedKeys = ensureUniqueTaskKeys(loaded.entries)
    for (const entry of loaded.entries) {
      if (!changedKeys.has(entry.id) && !loaded.dirty.includes(entry.id)) {
        continue
      }
      try {
        await writeTaskConfigEntry(dir, entry)
      } catch (err) {
        logger.warn(`rewrite task config ${entry.id} failed: ${err}`)
      }
    }

    this.taskConfigs = sortTaskConfigEntries(loaded.entries)
    const interfaceKey = rootService.activeResource?.interfaceRelative ?? ''
    const saved = stateService.state.activeTaskConfigByInterface ?? {}
    let activeId = saved[interfaceKey]
    if (!activeId || !this.taskConfigs.some(entry => entry.id === activeId)) {
      const mirrored = JSON.stringify(this.interfaceConfigJson.task ?? [])
      const matched = this.taskConfigs.find(entry => JSON.stringify(entry.task) === mirrored)
      activeId = (matched ?? this.taskConfigs[0]).id
      stateService.reduce({
        activeTaskConfigByInterface: {
          ...saved,
          [interfaceKey]: activeId
        }
      })
    }
    this.activeTaskConfigId = activeId

    const active = this.activeTaskConfig
    if (!active) {
      return
    }
    if (JSON.stringify(this.interfaceConfigJson.task ?? []) !== JSON.stringify(active.task)) {
      await this.reduceConfig({ task: structuredClone(active.task) })
    } else {
      this.interfaceConfigChanged.fire()
    }
  }

  listTaskConfigs() {
    return this.taskConfigs.map(entry => {
      return {
        id: entry.id,
        name: entry.name,
        order: entry.order,
        count: entry.task.length
      }
    })
  }

  private taskFail(error: string): TaskActionResult {
    return { ok: false, error }
  }

  private taskOk(): TaskActionResult {
    return { ok: true }
  }

  private async commitTaskConfigs(): Promise<TaskActionResult> {
    const active = this.activeTaskConfig
    const dir = this.taskConfigDir
    if (!active || !dir) {
      return this.taskFail(t('maa.task.config.error.no-interface'))
    }
    try {
      await writeTaskConfigEntry(dir, active)
      await this.reduceConfig({ task: structuredClone(active.task) })
      return this.taskOk()
    } catch (err) {
      logger.error(`commit task config failed: ${err}`)
      return this.taskFail(t('maa.task.config.error.write-failed', `${err}`))
    }
  }

  async createTaskConfig(name: string): Promise<TaskActionResult> {
    const dir = this.taskConfigDir
    if (!dir) {
      return this.taskFail(t('maa.task.config.error.no-interface'))
    }
    const order = this.taskConfigs.reduce((max, entry) => Math.max(max, entry.order), -1) + 1
    const entry = createTaskConfigEntry(
      name.trim() || t('maa.task.config.default-config-name'),
      order
    )
    try {
      await writeTaskConfigEntry(dir, entry)
    } catch (err) {
      logger.error(`create task config failed: ${err}`)
      return this.taskFail(t('maa.task.config.error.write-failed', `${err}`))
    }
    this.taskConfigs = sortTaskConfigEntries([...this.taskConfigs, entry])
    return this.switchTaskConfig(entry.id)
  }

  async renameTaskConfig(id: string, name: string): Promise<TaskActionResult> {
    const entry = this.taskConfigs.find(info => info.id === id)
    if (!entry) {
      return this.taskFail(t('maa.task.config.error.not-found'))
    }
    const finalName = name.trim()
    if (!finalName) {
      return this.taskFail(t('maa.task.config.error.invalid-name'))
    }
    const dir = this.taskConfigDir
    if (!dir) {
      return this.taskFail(t('maa.task.config.error.no-interface'))
    }
    entry.name = finalName
    try {
      await writeTaskConfigEntry(dir, entry)
    } catch (err) {
      logger.error(`rename task config failed: ${err}`)
      return this.taskFail(t('maa.task.config.error.write-failed', `${err}`))
    }
    this.interfaceConfigChanged.fire()
    return this.taskOk()
  }

  async duplicateTaskConfig(id: string): Promise<TaskActionResult> {
    const source = this.taskConfigs.find(entry => entry.id === id)
    const dir = this.taskConfigDir
    if (!source || !dir) {
      return this.taskFail(
        source ? t('maa.task.config.error.no-interface') : t('maa.task.config.error.not-found')
      )
    }
    const order = this.taskConfigs.reduce((max, entry) => Math.max(max, entry.order), -1) + 1
    const entry = createTaskConfigEntry(t('maa.task.config.copy-name', source.name), order)
    entry.task = structuredClone(source.task).map(task => {
      return {
        ...task,
        __key: v4()
      }
    })
    try {
      await writeTaskConfigEntry(dir, entry)
    } catch (err) {
      logger.error(`duplicate task config failed: ${err}`)
      return this.taskFail(t('maa.task.config.error.write-failed', `${err}`))
    }
    this.taskConfigs = sortTaskConfigEntries([...this.taskConfigs, entry])
    return this.switchTaskConfig(entry.id)
  }

  async deleteTaskConfig(id: string): Promise<TaskActionResult> {
    if (this.taskConfigs.length <= 1) {
      return this.taskFail(t('maa.task.config.error.last-config'))
    }
    const ordered = sortTaskConfigEntries(this.taskConfigs)
    const index = ordered.findIndex(entry => entry.id === id)
    if (index < 0) {
      return this.taskFail(t('maa.task.config.error.not-found'))
    }
    if (this.isTaskConfigInUse(id)) {
      return this.taskFail(t('maa.task.config.error.in-use'))
    }
    const dir = this.taskConfigDir
    if (!dir) {
      return this.taskFail(t('maa.task.config.error.no-interface'))
    }
    const wasActive = this.activeTaskConfigId === id
    const fallback = ordered[index + 1] ?? ordered[index - 1]
    try {
      await deleteTaskConfigEntry(dir, id)
    } catch (err) {
      logger.error(`delete task config failed: ${err}`)
      return this.taskFail(t('maa.task.config.error.write-failed', `${err}`))
    }
    this.taskConfigs = this.taskConfigs.filter(entry => entry.id !== id)
    if (wasActive) {
      return this.switchTaskConfig(fallback.id)
    }
    this.interfaceConfigChanged.fire()
    return this.taskOk()
  }

  async reorderTaskConfigs(ids: string[]): Promise<TaskActionResult> {
    const reordered = applyTaskConfigOrder(this.taskConfigs, ids)
    const dir = this.taskConfigDir
    if (!reordered || !dir) {
      return this.taskFail(
        reordered ? t('maa.task.config.error.no-interface') : t('maa.task.config.error.not-found')
      )
    }
    try {
      for (const entry of reordered) {
        await writeTaskConfigEntry(dir, entry)
      }
    } catch (err) {
      logger.error(`reorder task configs failed: ${err}`)
      return this.taskFail(t('maa.task.config.error.write-failed', `${err}`))
    }
    this.taskConfigs = reordered
    this.interfaceConfigChanged.fire()
    return this.taskOk()
  }

  async switchTaskConfig(id: string): Promise<TaskActionResult> {
    const entry = this.taskConfigs.find(info => info.id === id)
    if (!entry) {
      return this.taskFail(t('maa.task.config.error.not-found'))
    }
    this.activeTaskConfigId = id
    const interfaceKey = rootService.activeResource?.interfaceRelative ?? ''
    stateService.reduce({
      activeTaskConfigByInterface: {
        ...(stateService.state.activeTaskConfigByInterface ?? {}),
        [interfaceKey]: id
      }
    })
    try {
      await this.reduceConfig({ task: structuredClone(entry.task) })
    } catch (err) {
      logger.error(`switch task config failed: ${err}`)
      return this.taskFail(t('maa.task.config.error.write-failed', `${err}`))
    }
    return this.taskOk()
  }

  isTaskConfigInUse(id: string) {
    return Object.values(serverService.instMap).some(panel => panel.taskConfigId === id)
  }

  async addTasks(names: string[]): Promise<TaskActionResult> {
    const active = this.activeTaskConfig
    if (!active) {
      return this.taskFail(t('maa.task.config.error.no-interface'))
    }
    let changed = false
    for (const name of names) {
      if (!name || active.task.some(task => task.name === name)) {
        continue
      }
      active.task.push({
        name,
        option: {},
        __key: v4()
      })
      changed = true
    }
    return changed ? this.commitTaskConfigs() : this.taskOk()
  }

  async removeTasks(keys: string[]): Promise<TaskActionResult> {
    const active = this.activeTaskConfig
    if (!active) {
      return this.taskFail(t('maa.task.config.error.no-interface'))
    }
    const removed = new Set(keys)
    const next = active.task.filter(task => !task.__key || !removed.has(task.__key))
    if (next.length === active.task.length) {
      return this.taskOk()
    }
    active.task = next
    return this.commitTaskConfigs()
  }

  async clearTasks(): Promise<TaskActionResult> {
    const active = this.activeTaskConfig
    if (!active) {
      return this.taskFail(t('maa.task.config.error.no-interface'))
    }
    active.task = []
    return this.commitTaskConfigs()
  }

  async reorderTasks(keys: string[]): Promise<TaskActionResult> {
    const active = this.activeTaskConfig
    if (!active) {
      return this.taskFail(t('maa.task.config.error.no-interface'))
    }
    if (keys.length !== active.task.length) {
      return this.taskFail(t('maa.task.config.error.not-found'))
    }
    const byKey = new Map(active.task.map(task => [task.__key ?? '', task]))
    if (keys.some(key => !byKey.has(key)) || new Set(keys).size !== keys.length) {
      return this.taskFail(t('maa.task.config.error.not-found'))
    }
    active.task = keys.map(key => byKey.get(key)!)
    return this.commitTaskConfigs()
  }

  async configTask(
    key: string,
    option: string,
    value: undefined | string | string[] | Record<string, string>
  ): Promise<TaskActionResult> {
    const active = this.activeTaskConfig
    if (!active) {
      return this.taskFail(t('maa.task.config.error.no-interface'))
    }
    const task = active.task.find(info => info.__key === key)
    if (!task) {
      return this.taskFail(t('maa.task.config.error.not-found'))
    }
    if (value === undefined) {
      delete task.option?.[option]
    } else {
      task.option = task.option ?? {}
      task.option[option] = value
    }
    return this.commitTaskConfigs()
  }

  async applyPresetToActive(presetName: string): Promise<TaskActionResult> {
    const active = this.activeTaskConfig
    if (!active) {
      return this.taskFail(t('maa.task.config.error.no-interface'))
    }
    const preset = this.interfaceJson.preset?.find(info => info.name === presetName)
    if (!preset) {
      return this.taskFail(t('maa.task.config.error.not-found'))
    }
    active.task =
      preset.task?.map(presetTask => {
        return {
          name: presetTask.name,
          option: presetTask.option ?? {},
          __key: v4()
        }
      }) ?? []
    return this.commitTaskConfigs()
  }

  fixConfig() {
    const fixConfig: InterfaceConfig = {}

    let ctrlFixed = false
    if (typeof this.interfaceConfigJson.controller === 'object') {
      // 老版本插件使用的是对象, 兼容下
      ctrlFixed = true
      fixConfig.controller = (this.interfaceConfigJson.controller as { name: string }).name
    }

    let resFixed = false
    const prevRes = this.interfaceJson.resource?.find(
      x => x.name === this.interfaceConfigJson.resource
    )
    if (!prevRes && this.interfaceJson.resource) {
      resFixed = true
      fixConfig.resource = this.interfaceJson.resource[0].name
    }

    let taskFixed = false
    const tasks = this.interfaceConfigJson.task ?? []
    const fixedTasks = tasks.map(task => {
      const newTask = {
        ...task
      }
      if (!newTask.__key) {
        taskFixed = true
        newTask.__key = v4()
      }
      if (Array.isArray(newTask.option)) {
        const newOptions: Record<string, Record<string, string>> = {}
        for (const { name, value } of newTask.option as { name: string; value: string }[]) {
          newOptions[name] = {
            default: value
          }
        }
        taskFixed = true
        newTask.option = newOptions
      }
      return newTask
    })
    if (taskFixed) {
      fixConfig.task = fixedTasks
    }
    if (ctrlFixed || resFixed || taskFixed) {
      return fixConfig
    } else {
      return null
    }
  }

  async reduceConfig(config?: InterfaceConfig) {
    this.interfaceConfigJson = {
      ...this.interfaceConfigJson,
      ...config
    }
    this.interfaceConfigChanged.fire()

    const root = rootService.activeResource
    if (!root) {
      return
    }
    const configPath = root.configUri.fsPath
    await fs.mkdir(path.dirname(configPath), { recursive: true })
    // 末尾换行：该文件落在用户项目里，无换行会让项目的 prettier --check 变红
    await fs.writeFile(configPath, JSON.stringify(this.interfaceConfigJson, null, 4) + '\n')
  }

  updateResource() {
    this.interfaceBundle?.switchActive(
      this.interfaceConfigJson?.controller ?? '',
      this.interfaceConfigJson?.resource ?? ''
    )
  }

  suggestResource() {
    return this.resourcePaths.length > 0 ? this.resourcePaths[this.resourcePaths.length - 1] : null
  }

  /**
   * 一次性识别工具（裁剪工具的快速识别）需要的 agent 上下文：只读取 interface 声明，
   * 不构建 controller/task，因此没有控制器或设备时也能取到。
   */
  async buildAgentRuntime(): Promise<{
    root: string
    resources: string[]
    agents: AgentRuntime[]
  } | null> {
    if (!rootService.activeResource || !this.interfaceBundle) {
      return null
    }

    const projectDir = vscode.Uri.joinPath(
      rootService.activeResource.workspace,
      rootService.activeResource.dirRelative
    ).fsPath
    const replaceVar = (x: string) => x.replaceAll('{PROJECT_DIR}', projectDir)
    const debugSessionMapper = await this.loadDebugSessionMapper()

    const data = this.interfaceJson
    const declared: AgentConfig[] = []
    if (data.agent) {
      if (Array.isArray(data.agent)) {
        declared.push(...data.agent)
      } else {
        declared.push(data.agent)
      }
    }

    const agents: AgentRuntime[] = []
    for (const agent of declared) {
      if (!agent.child_exec) {
        continue
      }

      agents.push({
        child_exec: replaceVar(agent.child_exec),
        child_args: agent.child_args?.map(replaceVar),
        identifier: agent.identifier,
        debug_session: debugSessionMapper[agent.child_exec]
      })
    }

    return {
      root: projectDir,
      resources: this.interfaceBundle.paths,
      agents
    }
  }

  /** `mse_config.json` 与 maatools 配置里把 agent 的 child_exec 映射到调试会话名 */
  private async loadDebugSessionMapper(): Promise<Record<string, string>> {
    const cfgPath = vscode.Uri.joinPath(
      rootService.activeResource!.workspace,
      '.vscode',
      'mse_config.json'
    ).fsPath
    const debugSessionMapper: Record<string, string> = {}
    if (existsSync(cfgPath)) {
      const cfg = JSON.parse(await fs.readFile(cfgPath, 'utf8')) as {
        'agent.debug'?: Record<string, string>
      }
      if (cfg['agent.debug']) {
        Object.assign(debugSessionMapper, cfg['agent.debug'])
      }
    }
    if (rootService.config?.vscode?.agents) {
      Object.assign(debugSessionMapper, rootService.config.vscode.agents)
    }
    return debugSessionMapper
  }

  resolveRelative(uri: vscode.Uri) {
    for (const res of this.resourcePaths) {
      if (uri.fsPath.startsWith(res.fsPath)) {
        return uri.fsPath.replace(res.fsPath, '')
      }
    }
    return null
  }

  shouldFilter(uri: vscode.Uri) {
    const fileName = path.basename(uri.fsPath)
    if (fileName === 'interface.json' || fileName === 'interface.jsonc') {
      return false
    }
    const rel = this.resolveRelative(uri)
    if (rel) {
      const segs = rel.split(/[/\\]+/)
      return !!segs.find(x => x.startsWith('.'))
    }
    return true
  }

  async buildControllerRuntime(
    showError = true,
    configOverride?: InterfaceConfig
  ): Promise<ControllerRuntime | null> {
    if (!(await serverService.fetchConstants())) {
      return null
    }

    if (!rootService.activeResource) {
      return null
    }

    const data = this.interfaceJson
    const config = configOverride
      ? { ...this.interfaceConfigJson, ...configOverride }
      : this.interfaceConfigJson
    if (!data || !config) {
      return null
    }

    // Linux 控制器依赖 MaaFramework 5.13.0-beta.3 起提供的 maa.LinuxController API，
    // 旧版本运行时会报“不支持”而不是崩溃；在执行前就给出明确提示
    const ctrlInfo = data.controller?.find(x => x.name === config.controller)
    if (
      ctrlInfo?.type === 'Linux' &&
      semVerCompare(nativeService.version, linuxControllerMinimumMaaVersion) === -1
    ) {
      if (showError) {
        vscode.window.showErrorMessage(
          t(
            'maa.pi.error.linux-requires-newer-maa',
            config.controller ?? '<unknown>',
            linuxControllerMinimumMaaVersion,
            nativeService.version
          )
        )
      }
      return null
    }

    // IOS / MacOS 控制器所需的 binding API 引入版本不同，旧版本运行时会报“不支持”而不是崩溃；
    // 在执行前就给出明确提示
    const controllerMinimumVersion =
      ctrlInfo?.type === 'IOS'
        ? iosControllerMinimumMaaVersion
        : ctrlInfo?.type === 'MacOS'
          ? macosControllerMinimumMaaVersion
          : undefined
    if (
      controllerMinimumVersion &&
      semVerCompare(nativeService.version, controllerMinimumVersion) === -1
    ) {
      if (showError) {
        vscode.window.showErrorMessage(
          t(
            'maa.pi.error.ios-macos-requires-newer-maa',
            config.controller ?? '<unknown>',
            controllerMinimumVersion,
            nativeService.version
          )
        )
      }
      return null
    }

    const runtime = buildControllerRuntime(data, config)
    if (typeof runtime === 'string') {
      if (showError) {
        vscode.window.showErrorMessage(runtime)
      }
      return null
    }

    return runtime
  }

  async buildRuntime(skipTask = false, taskKeys?: string[]) {
    if (!(await serverService.fetchConstants())) {
      return '初始化失败'
    }

    if (!rootService.activeResource) {
      return '无interface'
    }
    const projectDir = vscode.Uri.joinPath(
      rootService.activeResource.workspace,
      rootService.activeResource.dirRelative
    ).fsPath

    const data = this.interfaceJson
    const config = taskKeys
      ? {
          ...this.interfaceConfigJson,
          task: (this.interfaceConfigJson.task ?? []).filter(
            task => task.__key && taskKeys.includes(task.__key)
          )
        }
      : this.interfaceConfigJson

    const result: Partial<InterfaceRuntime> = {}

    result.root = projectDir

    const ctrlRt = await this.buildControllerRuntime()
    if (!ctrlRt) {
      return '构建controller失败'
    }
    result.controller = ctrlRt

    const resRt = buildResourceRuntime(data, config)
    if (typeof resRt === 'string') {
      return resRt
    }

    result.resource = resRt

    result.task = {
      tasks: []
    }
    if (!skipTask) {
      const taskRt = buildTaskRuntime(data, config, ctrlRt, resRt)
      if (typeof taskRt === 'string') {
        return taskRt
      }

      result.task = taskRt
    }

    const agentRuntime = await this.buildAgentRuntime()
    if (!agentRuntime) {
      return '无interface'
    }
    result.agent = agentRuntime.agents

    return result as InterfaceRuntime
  }
}
