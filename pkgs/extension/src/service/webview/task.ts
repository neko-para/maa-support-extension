import * as fs from 'fs/promises'
import * as path from 'node:path'
import * as vscode from 'vscode'

import { locale, t } from '@nekosu/maa-locale'
import type {
  TaskActionResult,
  TaskHostState,
  TaskHostToWeb,
  TaskResolvedDescription,
  TaskWebToHost,
  WebToHost
} from '@nekosu/maa-types'

import { commands } from '../../command'
import { isMaaAssistantArknights } from '../../utils/fs'
import { getTooltipDisabled } from '../../utils/settings'
import { WebviewPanelProvider } from '../../utils/webview/panel'
import { BaseService, context } from '../context'
import { interfaceService, launchService, nativeService, rootService } from '../registry'
import { revealInterface } from '../utils/interfaceReveal'
import { isTaskDev } from './dev'

let currentPanel: WebviewTaskConfigPanel | null = null

export class WebviewTaskConfigService extends BaseService {
  constructor() {
    super()
    console.log('construct WebviewTaskConfigService')

    this.defer = vscode.commands.registerCommand(commands.OpenTaskConfig, async () => {
      if (isMaaAssistantArknights) {
        vscode.window.showWarningMessage(t('maa.task.config.error.maa-mode'))
        return false
      }
      return this.open()
    })
  }

  async open() {
    if (currentPanel) {
      currentPanel.panel.reveal()
      return true
    }
    currentPanel = new WebviewTaskConfigPanel()
    await currentPanel.init()
    return true
  }

  dispose() {
    currentPanel?.dispose()
    currentPanel = null
    super.dispose()
  }
}

class WebviewTaskConfigPanel extends WebviewPanelProvider<TaskHostToWeb, TaskWebToHost> {
  private disposables: vscode.Disposable[] = []
  private disposed = false
  private iconCache = new Map<string, string | null>()

  constructor() {
    super({
      context,
      folder: 'webview',
      index: 'task',
      webId: 'maa.view.task-config',
      title: t('maa.task.config.panel-title'),
      viewColumn: vscode.ViewColumn.Active,
      preserveFocus: false,
      iconPath: 'images/logo.png',
      dev: isTaskDev
    })

    this.disposables = [
      rootService.onRefreshingChanged(() => {
        this.pushState()
      }),
      rootService.onActiveResourceChanged(async () => {
        await interfaceService.waitForLoad()
        this.pushState()
        this.pushInterface()
      }),
      interfaceService.onInterfaceChanged(() => {
        this.pushInterface()
      }),
      interfaceService.onInterfaceImportChanged(() => {
        this.pushInterface()
      }),
      interfaceService.onInterfaceConfigChanged(() => {
        this.pushState()
      }),
      interfaceService.onLocaleChanged(() => {
        this.pushState()
      }),
      vscode.workspace.onDidChangeConfiguration(event => {
        if (event.affectsConfiguration('maa.webviewTooltipDisabled')) {
          this.pushState()
        }
      })
    ]
  }

  dispose() {
    if (this.disposed) {
      return
    }
    this.disposed = true
    for (const disposable of this.disposables) {
      disposable.dispose()
    }
    if (currentPanel === this) {
      currentPanel = null
    }
  }

  async recv(data: WebToHost<TaskWebToHost>) {
    switch (data.command) {
      case '__init':
        this.pushState()
        this.pushInterface()
        break
      case 'showSelect': {
        const choice = await vscode.window.showQuickPick<
          vscode.QuickPickItem & {
            value: string | number
          }
        >(
          data.options.map(option => {
            return {
              value: option.value,
              label: option.title,
              description: option.desc,
              detail: option.subtitle
            }
          })
        )
        this.response(data.seq, choice?.value ?? null)
        break
      }
      case 'translate':
        this.response(data.seq, this.translate(data.key))
        break
      case 'resolveIcon':
        this.response(data.seq, await this.resolveIcon(data.path))
        break
      case 'resolveAsset':
        this.response(data.seq, await this.resolveAsset(data.path, data.base))
        break
      case 'resolveDescription':
        this.response(data.seq, await this.resolveDescription(data.text))
        break
      case 'createConfig':
        this.response(data.seq, await interfaceService.createTaskConfig(data.name))
        break
      case 'renameConfig':
        this.response(data.seq, await interfaceService.renameTaskConfig(data.id, data.name))
        break
      case 'duplicateConfig':
        this.response(data.seq, await interfaceService.duplicateTaskConfig(data.id))
        break
      case 'deleteConfig':
        this.response(data.seq, await interfaceService.deleteTaskConfig(data.id))
        break
      case 'reorderConfigs':
        this.response(data.seq, await interfaceService.reorderTaskConfigs(data.ids))
        break
      case 'switchConfig':
        this.response(data.seq, await interfaceService.switchTaskConfig(data.id))
        break
      case 'addTask':
        this.response(data.seq, await interfaceService.addTasks([data.task]))
        break
      case 'addTasks':
        this.response(data.seq, await interfaceService.addTasks(data.tasks))
        break
      case 'removeTask':
        this.response(data.seq, await interfaceService.removeTasks([data.key]))
        break
      case 'removeTasks':
        this.response(data.seq, await interfaceService.removeTasks(data.keys))
        break
      case 'clearTasks':
        this.response(data.seq, await interfaceService.clearTasks())
        break
      case 'reorderTasks':
        this.response(data.seq, await interfaceService.reorderTasks(data.keys))
        break
      case 'configTask':
        this.response(
          data.seq,
          await interfaceService.configTask(data.key, data.option, data.value)
        )
        break
      case 'usePreset':
        this.response(data.seq, await interfaceService.applyPresetToActive(data.preset))
        break
      case 'runTask':
        this.response(data.seq, await this.runTask(data.key))
        break
      case 'revealInterface':
        await revealInterface(data.dest)
        break
    }
    if (data.builtin) {
      super.recv(data)
    }
  }

  private mimeTypeFor(file: string) {
    const ext = path.extname(file).toLowerCase()
    switch (ext) {
      case '.svg':
        return 'image/svg+xml'
      case '.jpg':
      case '.jpeg':
        return 'image/jpeg'
      case '.webp':
        return 'image/webp'
      case '.gif':
        return 'image/gif'
      case '.ico':
        return 'image/x-icon'
      case '.bmp':
        return 'image/bmp'
      default:
        return 'image/png'
    }
  }

  private async fetchDataUrl(url: string): Promise<string | null> {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(5000) })
      if (!response.ok) {
        return null
      }
      const contentType = response.headers.get('content-type')?.split(';')[0] || 'image/png'
      const data = Buffer.from(await response.arrayBuffer())
      return `data:${contentType};base64,${data.toString('base64')}`
    } catch {
      return null
    }
  }

  /** base 可以是 description 文件所在目录，也可以是 description 的 URL */
  private async resolveAsset(asset: string, base?: string) {
    const value = asset.trim()
    if (!value) {
      return null
    }
    if (/^data:/i.test(value)) {
      return value
    }
    if (/^https?:/i.test(value)) {
      return this.fetchDataUrl(value)
    }
    if (value.startsWith('//')) {
      return this.fetchDataUrl(`https:${value}`)
    }
    const cacheKey = `${base ?? ''}\u0000${value}`
    if (this.iconCache.has(cacheKey)) {
      return this.iconCache.get(cacheKey) ?? null
    }
    const candidates: string[] = []
    if (base && /^https?:/i.test(base)) {
      try {
        return await this.fetchDataUrl(new URL(value, base).toString())
      } catch {
        return null
      }
    }
    if (base && path.isAbsolute(base)) {
      candidates.push(path.resolve(base, value))
    }
    if (path.isAbsolute(value)) {
      candidates.push(value)
    }
    const root = interfaceService.interfaceBundle?.root
    if (root) {
      candidates.push(path.resolve(root, value))
    }
    for (const resource of interfaceService.resourcePaths) {
      candidates.push(path.resolve(resource.fsPath, value))
    }
    for (const file of candidates) {
      try {
        const data = await fs.readFile(file)
        const url = `data:${this.mimeTypeFor(file)};base64,${data.toString('base64')}`
        this.iconCache.set(cacheKey, url)
        return url
      } catch {
        // 尝试下一个候选路径
      }
    }
    this.iconCache.set(cacheKey, null)
    return null
  }

  private async runTask(key: string): Promise<TaskActionResult> {
    const exists = interfaceService.interfaceConfigJson.task?.some(task => task.__key === key)
    if (!exists) {
      return { ok: false, error: t('maa.task.config.error.not-found') }
    }
    const runtime = await interfaceService.buildRuntime(false, [key])
    if (typeof runtime === 'string') {
      return { ok: false, error: t('maa.task.config.run-failed', runtime) }
    }
    await launchService.launchRuntime(runtime)
    return { ok: true }
  }

  private async resolveIcon(icon: string) {
    return this.resolveAsset(icon)
  }

  private isDescriptionFilePath(value: string) {
    if (path.isAbsolute(value)) {
      return true
    }
    if (value.startsWith('./') || value.startsWith('../')) {
      return true
    }
    if (/\.(md|markdown|txt|json|html|htm)$/i.test(value)) {
      return true
    }
    const simple =
      /^[A-Za-z0-9_\-./\\]+$/.test(value) &&
      value.length >= 1 &&
      value.length <= 200 &&
      !/^\d+$/.test(value)
    return (
      (simple && /^[A-Z][A-Z0-9_-]*$/.test(value)) ||
      (simple && (value.includes('/') || value.includes('\\')))
    )
  }

  private async resolveDescription(text: string): Promise<TaskResolvedDescription> {
    const translated = this.translate(text)
    const value = translated.trim()
    const root = interfaceService.interfaceBundle?.root
    if (!value) {
      return { content: '', basePath: root }
    }
    if (/^https?:/i.test(value)) {
      try {
        const response = await fetch(value, { signal: AbortSignal.timeout(5000) })
        if (response.ok) {
          return { content: await response.text(), basePath: value }
        }
      } catch {
        // 回退原文
      }
      return { content: translated, basePath: value }
    }
    if (!this.isDescriptionFilePath(value)) {
      return { content: translated, basePath: root }
    }
    const candidates: string[] = []
    if (root) {
      candidates.push(path.resolve(root, value))
    }
    for (const resource of interfaceService.resourcePaths) {
      candidates.push(path.resolve(resource.fsPath, value))
    }
    for (const file of candidates) {
      try {
        return { content: await fs.readFile(file, 'utf8'), basePath: path.dirname(file) }
      } catch {
        // 尝试下一个资源目录
      }
    }
    return { content: translated, basePath: root }
  }

  /**
   * `$` 开头的国际化键；语言包没加载或键缺失时返回空串，
   * 让 UI 回退到 PI 协议规定的 name（label 未设置/未命中时显示 name）。
   */
  private translate(key: string) {
    if (!key.startsWith('$')) {
      return key
    }
    const bundle = interfaceService.interfaceBundle
    if (!bundle) {
      return ''
    }
    const preferredLocale = interfaceService.interfaceConfigJson.__locale
    const preferredIndex = bundle.langBundle.queryName(preferredLocale)
    const result = bundle.langBundle.queryKey(key.slice(1))
    return result?.[preferredIndex]?.value ?? ''
  }

  get state(): TaskHostState {
    return {
      isMAA: isMaaAssistantArknights,
      fwStatus: nativeService.currentVersionInfo,
      locale,
      tooltipDisabled: getTooltipDisabled(),

      interface: rootService.resourceRoots.map(root => root.interfaceRelative),
      activeInterface: rootService.activeResource?.interfaceRelative,
      refreshingInterface: rootService.refreshing,

      interfaceConfigJson: interfaceService.interfaceConfigJson,
      taskConfigs: interfaceService.listTaskConfigs(),
      activeTaskConfig: interfaceService.activeTaskConfigId,
      interfaceLocaleVersion: interfaceService.localeVersion,
      taskConfigErrors: interfaceService.taskConfigLoadErrors
    }
  }

  pushState() {
    this.send({
      command: 'updateState',
      state: this.state
    })
  }

  pushInterface() {
    this.send({
      command: 'updateInterface',
      interfaceJson: interfaceService.interfaceJson
    })
  }
}
