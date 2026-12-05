import * as net from 'node:net'
import * as rpc from 'vscode-jsonrpc/node'

import { initNoti, logNoti, shutdownNoti } from '@nekosu/maa-server-proto'

import { ipc, setupIpc } from './apis'
import {
  agentStopped,
  destroyInstance,
  findGamescopeInstances,
  findIosDevices,
  findMacosWindows,
  findWlrCompositor,
  getActDetail,
  getKnownTasks,
  getNode,
  getRecoDetail,
  getScreencap,
  postStop,
  postTask,
  resize,
  setupInst,
  updateCtrl
} from './maa'
import { option } from './options'
import { performColorMatch } from './tools/colorMatch'
import { performOcr } from './tools/ocr'
import { performReco, releaseQuickRecoSession } from './tools/reco'
import { performTemplateMatch } from './tools/templateMatch'

function makePromise<T>() {
  let res: (value: T) => void = () => {}
  const pro = new Promise<T>(resolve => {
    res = resolve
  })
  return [pro, res] as [Promise<T>, (value: T) => void]
}

let conn: rpc.MessageConnection | undefined

export async function initServer() {
  const [promise, resolve] = makePromise<boolean>()

  const socket = new net.Socket()
  socket.connect(
    {
      host: '127.0.0.1',
      port: option.port
    },
    () => {
      conn = rpc.createMessageConnection(socket, socket)

      conn.listen()

      conn.sendNotification(initNoti, option.id)

      conn.onNotification(shutdownNoti, () => {
        process.exit(0)
      })

      setupIpc(conn)

      ipc.fetchConstants = async () => {
        return {
          Status: maa.Status,
          AdbScreencapMethod: maa.AdbScreencapMethod,
          AdbInputMethod: maa.AdbInputMethod,
          Win32ScreencapMethod: maa.Win32ScreencapMethod,
          Win32InputMethod: maa.Win32InputMethod,
          GamepadType: maa.GamepadType,
          // Linux 控制器自 5.13.0-beta.3 起可用；那之前发布的 binding 不导出这两个常量，
          // 而服务端支持运行时切换框架版本，旧版本下这里仍要给出完整常量表
          // （数值见 MaaFramework MaaDef.h，协议稳定）
          LinuxScreencapMethod: maa.LinuxScreencapMethod ?? {
            Wlr: 1,
            ExtImage: 2,
            PipeWire: 4
          },
          LinuxInputMethod: maa.LinuxInputMethod ?? {
            Wlr: 1,
            UInput: 2,
            Libei: 4
          },
          // IOS 控制器自 5.16.0、MacOS 控制器自 5.10.0 起可用；更旧的 binding
          // 不导出这些常量表，这里回退到 MaaDef.h 的固定数值，保证 host 侧常量表形状完整
          IOSScreencapMethod: maa.IOSScreencapMethod ?? {
            Stream: '1',
            ScreenshotService: '2',
            All: '18446744073709551615',
            Default: '18446744073709551615'
          },
          IOSConnectionMethod: maa.IOSConnectionMethod ?? {
            Auto: 0,
            USB: 1,
            WiFi: 2
          },
          MacOSScreencapMethod: maa.MacOSScreencapMethod ?? {
            ScreenCaptureKit: '1'
          },
          MacOSInputMethod: maa.MacOSInputMethod ?? {
            GlobalEvent: '1',
            PostToPid: '2'
          },
          Global: {
            version_from_macro: maa.Global.version_from_macro,
            version: maa.Global.version
          }
        }
      }

      ipc.updateController = updateCtrl
      ipc.setupInstance = setupInst
      ipc.getScreencap = getScreencap
      ipc.resize = resize
      ipc.performOcr = performOcr
      ipc.performTemplateMatch = performTemplateMatch
      ipc.performColorMatch = performColorMatch
      ipc.performReco = performReco
      // 协议层 MarkReturnPromise 要求返回值包一层 Promise，释放本身是同步的
      ipc.releaseRecoSession = async () => {
        releaseQuickRecoSession()
      }

      ipc.refreshAdb = async (adbPath?: string) => {
        return (await maa.AdbController.find(adbPath)) ?? []
      }
      ipc.refreshDesktop = async () => {
        return (await maa.Win32Controller.find()) ?? []
      }
      ipc.refreshGamescope = findGamescopeInstances
      ipc.refreshWlrCompositor = findWlrCompositor
      ipc.refreshIos = findIosDevices
      ipc.refreshMacos = findMacosWindows
      ipc.postTask = postTask
      ipc.postStop = postStop
      ipc.getKnownTasks = getKnownTasks
      ipc.destroyInstance = destroyInstance

      ipc.getRecoDetail = getRecoDetail
      ipc.getActDetail = getActDetail
      ipc.getNode = getNode

      ipc.agentStopped = agentStopped

      resolve(true)
    }
  )
  socket.on('error', () => {
    resolve(false)
  })

  return promise
}

export const logger = {
  info(msg: string) {
    conn?.sendNotification(logNoti, 'info', msg)
  },
  warn(msg: string) {
    conn?.sendNotification(logNoti, 'warn', msg)
  },
  error(msg: string) {
    conn?.sendNotification(logNoti, 'error', msg)
  }
}
