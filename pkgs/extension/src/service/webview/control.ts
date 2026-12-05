import * as fs from 'fs/promises'
import { v4 } from 'uuid'
import * as vscode from 'vscode'

import { locale, t } from '@nekosu/maa-locale'
import type { ControlHostState, ControlHostToWeb, ControlWebToHost } from '@nekosu/maa-types'

import { commands } from '../../command'
import { isMaaAssistantArknights } from '../../utils/fs'
import { getTooltipDisabled } from '../../utils/settings'
import { WebviewProvider, provideWebview } from '../../utils/webview/view'
import { BaseService, context } from '../context'
import {
  interfaceService,
  launchService,
  nativeService,
  rootService,
  serverService,
  shortcutService,
  stateService
} from '../registry'
import { revealInterface } from '../utils/interfaceReveal'
import { isCtrlDev } from './dev'

export class WebviewControlService extends BaseService {
  provider?: WebviewProvider<ControlHostToWeb, ControlWebToHost>

  constructor() {
    super()
  }

  async init() {
    this.provider = provideWebview<ControlHostToWeb, ControlWebToHost>({
      context,
      folder: 'webview',
      index: 'control',
      webId: 'maa.view.control-panel',
      dev: isCtrlDev
    })

    this.provider.recv = async data => {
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
            data.options.map(opt => {
              return {
                value: opt.value,
                label: opt.title,
                description: opt.desc,
                detail: opt.subtitle
              }
            })
          )
          this.provider?.response(data.seq, choice?.value ?? null)
          break
        }
        case 'toolkitJump':
          switch (data.target) {
            case 'ext-log':
              await vscode.commands.executeCommand(commands.OpenExtLog)
              break
            case 'crop-tool':
              await vscode.commands.executeCommand(commands.OpenCrop)
              break
            case 'switch-maa-ver':
              await vscode.commands.executeCommand(commands.NativeSelectMaa)
              break
            case 'switch-admin':
              serverService.switchAdmin()
              this.pushState()
              break
            case 'switch-debug-mode':
              serverService.switchDebugMode()
              this.pushState()
              break
            case 'switch-save-draw':
              serverService.switchSaveDraw()
              this.pushState()
              break
            case 'switch-save-on-error':
              serverService.switchSaveOnError()
              this.pushState()
              break
            case 'activate-shortcuts':
              await shortcutService.activate()
              this.pushState()
              break
          }
          this.provider?.response(data.seq, null)
          break
        case 'refreshInterface':
          await rootService.refresh()
          break
        case 'selectInterface':
          rootService.selectPath(data.path)
          break
        case 'openTaskConfig':
          await vscode.commands.executeCommand(commands.OpenTaskConfig)
          this.provider?.response(data.seq, null)
          break
        case 'selectTaskConfig': {
          const result = await interfaceService.switchTaskConfig(data.id)
          if (!result.ok) {
            vscode.window.showErrorMessage(result.error)
          }
          this.provider?.response(data.seq, result)
          break
        }
        case 'selectResource':
          interfaceService.reduceConfig({
            resource: data.name
          })
          break
        case 'selectController': {
          const name =
            data.index === -1
              ? '$fixed'
              : interfaceService.interfaceJson.controller?.[data.index].name
          interfaceService.reduceConfig({
            controller: name
          })
          break
        }
        case 'refreshAdb': {
          const ipc = await serverService.ensureServer()
          this.provider?.response(data.seq, (await ipc?.refreshAdb()) ?? [])
          break
        }
        case 'refreshDesktop': {
          const ipc = await serverService.ensureServer()
          this.provider?.response(data.seq, (await ipc?.refreshDesktop()) ?? [])
          break
        }
        case 'refreshGamescope': {
          const ipc = await serverService.ensureServer()
          this.provider?.response(data.seq, (await ipc?.refreshGamescope()) ?? [])
          break
        }
        case 'refreshWlrCompositor': {
          const ipc = await serverService.ensureServer()
          this.provider?.response(data.seq, (await ipc?.refreshWlrCompositor()) ?? [])
          break
        }
        case 'refreshIos': {
          const ipc = await serverService.ensureServer()
          this.provider?.response(data.seq, (await ipc?.refreshIos()) ?? [])
          break
        }
        case 'refreshMacos': {
          const ipc = await serverService.ensureServer()
          this.provider?.response(data.seq, (await ipc?.refreshMacos()) ?? [])
          break
        }
        case 'configAdb':
          interfaceService.reduceConfig({
            adb: {
              adb_path: data.adb,
              address: data.address,
              screencap: data.screencap,
              input: data.input,
              config: data.config
            }
          })
          break
        case 'configDesktop':
          interfaceService.reduceConfig({
            [data.type]: {
              hwnd: data.handle
            }
          })
          break
        case 'configPlayCover':
          interfaceService.reduceConfig({
            playcover: {
              address: data.address
            }
          })
          break
        case 'configLinux':
          interfaceService.reduceConfig({
            linux: data.linux
          })
          break
        case 'configIos':
          interfaceService.reduceConfig({
            ios: {
              udid: data.udid
            }
          })
          break
        case 'configMacos':
          interfaceService.reduceConfig({
            macos: {
              window_id: data.window_id
            }
          })
          break
        case 'uploadImage': {
          const options: vscode.OpenDialogOptions = {
            canSelectMany: false,
            openLabel: 'Upload',
            filters: {
              'Png files': ['png']
            },
            defaultUri: stateService.state.uploadDir
              ? vscode.Uri.file(stateService.state.uploadDir)
              : undefined
          }
          const files = await vscode.window.showOpenDialog(options)
          if (!files || files.length === 0) {
            break
          }

          const folder = vscode.Uri.joinPath(context.storageUri!, 'fixed')
          await fs.mkdir(folder.fsPath, { recursive: true })
          const target = vscode.Uri.joinPath(folder, v4() + '.png')
          await fs.copyFile(files[0].fsPath, target.fsPath)
          await interfaceService.reduceConfig({
            vscFixed: {
              image: target.fsPath
            }
          })
          break
        }
        case 'usePreset': {
          const result = await interfaceService.applyPresetToActive(data.preset)
          if (!result.ok) {
            vscode.window.showErrorMessage(result.error)
          }
          break
        }
        case 'addTask':
          await interfaceService.addTasks([data.task])
          break
        case 'removeTask':
          await interfaceService.removeTasks([data.key])
          break
        case 'configTask':
          await interfaceService.configTask(data.key, data.option, data.value)
          break
        case 'revealInterface': {
          await revealInterface(data.dest)
          break
        }
        case 'launch': {
          const runtime = await interfaceService.buildRuntime()
          if (typeof runtime === 'string') {
            vscode.window.showErrorMessage(t('maa.pi.error.generate-runtime-failed', runtime))
            break
          }
          launchService.launchRuntime(runtime)
          break
        }
        case 'translate': {
          if (!data.key.startsWith('$')) {
            this.provider?.response(data.seq, data.key)
            break
          }
          const intBundle = interfaceService.interfaceBundle
          if (!intBundle) {
            this.provider?.response(data.seq, data.key)
            break
          }

          const preferredLocale = interfaceService.interfaceConfigJson.__locale
          const preferredIndex = intBundle.langBundle.queryName(preferredLocale)

          const result = intBundle.langBundle.queryKey(data.key.slice(1))
          this.provider?.response(data.seq, result?.[preferredIndex]?.value ?? data.key)
          break
        }
        case 'maa.evalTask':
          await vscode.commands.executeCommand(commands.EvalTask, data.task)
          break
        case 'maa.evalExpr':
          await vscode.commands.executeCommand(
            commands.EvalExpr,
            data.expr,
            data.host,
            stateService.state.evalTaskConfig?.stripList ?? true
          )
          break
        case 'maa.updateEvalConfig':
          stateService.reduce({
            evalTaskConfig: data.config
          })
          this.pushState()
          break
      }
    }

    this.defer = rootService.onRefreshingChanged(() => {
      this.pushState()
    })

    this.defer = rootService.onActiveResourceChanged(() => {
      this.pushState()
    })

    this.defer = interfaceService.onInterfaceChanged(() => {
      this.pushInterface()
    })

    this.defer = interfaceService.onInterfaceConfigChanged(() => {
      this.pushState()
    })

    this.defer = interfaceService.onLocaleChanged(() => {
      this.pushState()
    })

    this.defer = serverService.onStatusChanged(() => {
      this.pushState()
    })

    this.defer = shortcutService.onTargetChanged(() => {
      this.pushState()
    })

    this.defer = nativeService.onVersionChanged(() => {
      this.pushState()
    })

    this.defer = vscode.workspace.onDidChangeConfiguration(event => {
      if (event.affectsConfiguration('maa.webviewTooltipDisabled')) {
        this.pushState()
      }
    })
  }

  get state(): ControlHostState {
    return {
      isMAA: isMaaAssistantArknights,
      fwStatus: nativeService.currentVersionInfo,
      locale,

      admin: process.platform === 'win32' ? serverService.rpc.admin : undefined,
      debugMode: serverService.debugMode,
      saveDraw: serverService.saveDraw,
      saveOnError: serverService.saveOnError,
      shortcutTarget: shortcutService.isTarget,

      interface: rootService.resourceRoots.map(root => root.interfaceRelative),
      activeInterface: rootService.activeResource?.interfaceRelative,
      refreshingInterface: rootService.refreshing,

      interfaceConfigJson: interfaceService.interfaceConfigJson,
      taskConfigs: interfaceService.listTaskConfigs(),
      activeTaskConfig: interfaceService.activeTaskConfigId,
      interfaceLocaleVersion: interfaceService.localeVersion,

      evalTaskConfig: stateService.state.evalTaskConfig,
      tooltipDisabled: getTooltipDisabled()
    }
  }

  pushState() {
    this.provider?.send({
      command: 'updateState',
      state: this.state
    })
  }

  pushInterface() {
    this.provider?.send({
      command: 'updateInterface',
      interfaceJson: interfaceService.interfaceJson
    })
  }
}
