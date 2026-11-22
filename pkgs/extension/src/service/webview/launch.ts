import * as vscode from 'vscode'

import { locale } from '@nekosu/maa-locale'
import type { TaskName } from '@nekosu/maa-pipeline-manager'
import type {
  LaunchHostState,
  LaunchHostToWeb,
  LaunchWebToHost,
  RealtimeEndReason,
  WebToHost
} from '@nekosu/maa-types'

import { commands } from '../../command'
import { isMaaAssistantArknights } from '../../utils/fs'
import { logger } from '../../utils/logger'
import { getTooltipDisabled } from '../../utils/settings'
import { WebviewPanelProvider } from '../../utils/webview/panel'
import { context } from '../context'
import { interfaceService, nativeService, serverService, stateService } from '../registry'
import type { IpcType } from '../server'
import { openCropPanel } from './crop'
import { isLaunchDev } from './dev'

export class WebviewLaunchPanel extends WebviewPanelProvider<LaunchHostToWeb, LaunchWebToHost> {
  ipc: IpcType
  instance: string
  runtimeRoot: string
  /** 启动时使用的任务配置 id；用于阻止删除正在运行的配置 */
  taskConfigId?: string
  knownTasks: string[]
  sessionId: string
  sessionStartedAt: number
  sessionStarted: boolean = false
  sessionEnded: boolean = false
  configChangedDisposable?: vscode.Disposable
  stopped: boolean = false

  paused: boolean = false
  pausedResolve?: () => void

  constructor(
    ipc: IpcType,
    instance: string,
    runtimeRoot: string,
    title: string,
    viewColumn?: vscode.ViewColumn,
    preserveFocus = false
  ) {
    super({
      context,
      folder: 'webview',
      index: 'launch',
      webId: 'maa.view.launch',
      title,
      viewColumn: viewColumn ?? vscode.ViewColumn.Active,
      preserveFocus,
      iconPath: 'images/logo.png',
      dev: isLaunchDev
    })

    this.ipc = ipc
    this.instance = instance
    this.runtimeRoot = runtimeRoot
    this.knownTasks = []
    this.sessionId = `${instance}-${Date.now()}`
    this.sessionStartedAt = Date.now()
    this.configChangedDisposable = vscode.workspace.onDidChangeConfiguration(event => {
      if (
        event.affectsConfiguration('maa.launchAnalyzerUrl') ||
        event.affectsConfiguration('maa.webviewTooltipDisabled')
      ) {
        this.pushState()
      }
    })

    this.setup()
  }

  async setup() {
    this.knownTasks = (await this.ipc.getKnownTasks(this.instance)) ?? []
  }

  dispose() {
    console.log('launch panel dispose')
    this.configChangedDisposable?.dispose()
    this.configChangedDisposable = undefined

    this.pushRealtimeEnd('disposed')
    this.stop().finally(() => {
      this.send = () => {}
      this.ipc.destroyInstance(this.instance).catch(err => {
        logger.warn(`destroy instance ${this.instance} failed: ${err}`)
      })
    })

    delete serverService.instMap[this.instance]
  }

  async recv(data: WebToHost<LaunchWebToHost>) {
    switch (data.command) {
      case '__init':
        this.pushState()
        this.pushRealtimeStart()
        break
      case 'requestStop':
        await this.stop()
        this.pushState()
        break
      case 'requestReco': {
        const detail = await this.ipc.getRecoDetail(
          this.instance,
          data.reco_id.toString() as maa.RecoId
        )
        this.response(data.seq, detail)
        break
      }
      case 'requestAct': {
        const detail = await this.ipc.getActDetail(
          this.instance,
          data.action_id.toString() as maa.ActId
        )
        this.response(data.seq, detail)
        break
      }
      case 'requestNode': {
        const nodeData = await this.ipc.getNode(this.instance, data.node)
        this.response(data.seq, nodeData)
        break
      }
      case 'requestPause':
        this.pause()
        this.response(data.seq, null)
        break
      case 'requestContinue':
        this.cont()
        this.response(data.seq, null)
        break
      case 'updateBreakTasks':
        stateService.reduce({
          breakTasks: data.tasks
        })
        this.pushState()
        break
      case 'openCrop': {
        await openCropPanel(this.ipc, {
          image: data.image,
          detail: data.detail
        })
        break
      }
      case 'gotoTask':
        vscode.commands.executeCommand(commands.GotoTask, data.task)
        break
      case 'taskDoc':
        this.response(
          data.seq,
          interfaceService.interfaceBundle?.topLayer.getTaskDoc(data.task as TaskName) ?? ''
        )
        break
    }
    if (data.builtin) {
      super.recv(data)
    }
  }

  pause() {
    this.paused = true
    this.pushState()
  }

  cont() {
    if (this.pausedResolve) {
      setTimeout(this.pausedResolve, 0)
      this.pausedResolve = undefined
    }
    this.paused = false
    this.pushState()
  }

  async stop() {
    if (this.stopped) {
      this.pushRealtimeEnd('stopped')
      return
    }
    this.stopped = true
    this.cont()
    try {
      await this.ipc.postStop(this.instance)
    } catch (err) {
      // maa-server 可能已经退出、实例也可能已被销毁，停止失败不应升级为未捕获拒绝
      logger.warn(`stop instance ${this.instance} failed: ${err}`)
    } finally {
      this.pushRealtimeEnd('stopped')
    }
  }

  finish() {
    if (this.stopped) {
      this.pushRealtimeEnd('finished')
      return
    }
    this.stopped = true
    this.pushRealtimeEnd('finished')
    this.pushState()
  }

  async pushNotify(msg: maa.TaskerNotify | maa.TaskerContextNotify) {
    this.pushRealtimeStart()
    this.send({
      command: 'notifyStatus',
      msg
    })
    if (
      msg.msg === 'PipelineNode.Starting' ||
      msg.msg === 'ActionNode.Starting' ||
      msg.msg === 'RecognitionNode.Starting' ||
      msg.msg === 'NextList.Starting'
    ) {
      if (stateService.state.breakTasks?.includes(msg.name)) {
        this.pause()
      }
    }
    if (this.paused) {
      await new Promise<void>(resolve => {
        this.pausedResolve = resolve
      })
    }
  }

  get state(): LaunchHostState {
    return {
      isMAA: isMaaAssistantArknights,
      fwStatus: nativeService.currentVersionInfo,
      locale,
      analyzerUrl:
        (vscode.workspace.getConfiguration('maa').get('launchAnalyzerUrl') as string | undefined) ??
        '',
      tooltipDisabled: getTooltipDisabled(),

      stopped: this.stopped,
      paused: this.paused,
      knownTasks: this.knownTasks,
      breakTasks: stateService.state.breakTasks
    }
  }

  pushRealtimeStart() {
    if (this.sessionStarted || this.sessionEnded) {
      return
    }
    this.sessionStarted = true
    this.send({
      command: 'realtimeStart',
      params: {
        sessionId: this.sessionId,
        instanceId: this.instance,
        source: 'maa-support-extension',
        supportVersion: (context.extension.packageJSON as { version?: string }).version,
        maaVersion: nativeService.version,
        startedAt: this.sessionStartedAt
      }
    })
  }

  pushRealtimeEnd(reason: RealtimeEndReason) {
    if (this.sessionEnded) {
      return
    }
    if (!this.sessionStarted) {
      this.pushRealtimeStart()
    }
    this.sessionEnded = true
    this.send({
      command: 'realtimeEnd',
      params: {
        sessionId: this.sessionId,
        reason,
        endedAt: Date.now()
      }
    })
  }

  pushState() {
    this.send({
      command: 'updateState',
      state: this.state
    })
  }
}
