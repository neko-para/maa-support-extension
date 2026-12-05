import type { Interface, InterfaceConfig, OptionTrace } from '@nekosu/maa-pipeline-manager'

import type { HostStateBase } from './base'
import type { TaskConfigSummary } from './task'

export type EvalTaskConfig = {
  expandList?: boolean
  stripList?: boolean // default true
}

export type ControlHostState = HostStateBase & {
  admin?: boolean
  debugMode?: boolean
  saveDraw?: boolean
  saveOnError?: boolean
  shortcutTarget?: boolean

  interface?: string[]
  activeInterface?: string
  refreshingInterface?: boolean

  interfaceConfigJson?: InterfaceConfig
  taskConfigs?: TaskConfigSummary[]
  activeTaskConfig?: string
  interfaceLocaleVersion?: number

  evalTaskConfig?: EvalTaskConfig
}

export type ControlHostToWeb =
  | {
      command: 'updateState'
      state: ControlHostState
    }
  | {
      command: 'updateInterface'
      interfaceJson: Interface
    }

export type NativeSelectOption = {
  value: string | number
  title: string
  desc?: string
  subtitle?: string
}
export type ToolkitJumpTarget =
  | 'ext-log'
  | 'crop-tool'
  | 'switch-maa-ver'
  | 'switch-admin'
  | 'switch-debug-mode'
  | 'switch-save-draw'
  | 'switch-save-on-error'
  | 'activate-shortcuts'

export type InterfaceRevealOption =
  | {
      type: 'entry'
      entry: string
      task: string
    }
  | {
      type: 'controller'
      ctrl: string
    }
  | {
      type: 'resource'
      res: string
    }
  | {
      type: 'task'
      task: string
    }
  | {
      type: 'option'
      option: string
    }
  | {
      type: 'case'
      option: string
      case: string
    }
  | {
      type: 'input'
      option: string
      name: string
    }
  | {
      type: 'option_ref'
      trace: OptionTrace
    }

export type ControlWebToHost =
  | {
      // return string | number | null
      command: 'showSelect'
      options: NativeSelectOption[]
    }
  | {
      // return null
      command: 'toolkitJump'
      target: ToolkitJumpTarget
    }
  | {
      command: 'refreshInterface'
    }
  | {
      command: 'selectInterface'
      path: string
    }
  | {
      // return null
      command: 'openTaskConfig'
    }
  | {
      // 返回 TaskActionResult
      command: 'selectTaskConfig'
      id: string
    }
  | {
      command: 'selectResource'
      name: string
    }
  | {
      command: 'selectController'
      index: number
    }
  | {
      // return [name: string, adb_path: string, address: string, screencap_methods: maa.Uint64, input_methods: maa.Uint64, config: string][] | null
      command: 'refreshAdb'
    }
  | {
      // return [handle: string, class_name: string, window_name: string][] | null
      command: 'refreshDesktop'
    }
  | {
      // return [display_no: number, pipewire_node_id: number, eis_socket_path: string][] | null
      command: 'refreshGamescope'
    }
  | {
      // return [id: number, socket_path: string, socket_name: string][] | null
      command: 'refreshWlrCompositor'
    }
  | {
      // return [name: string, udid: string, screencap_methods: maa.Uint64, connections_json: string, state: string][] | null
      command: 'refreshIos'
    }
  | {
      // return [handle: string, class_name: string, window_name: string][] | null
      command: 'refreshMacos'
    }
  | {
      command: 'configAdb'
      adb: string
      address: string
      screencap: maa.ScreencapOrInputMethods
      input: maa.ScreencapOrInputMethods
      config: string
    }
  | {
      command: 'configDesktop'
      type: 'win32' | 'gamepad'
      handle: maa.DesktopHandle
    }
  | {
      command: 'configPlayCover'
      address: string
    }
  | {
      command: 'configLinux'
      linux: {
        display_no?: number
        wlr_socket_path?: string
        uinput_screen_width?: number
        uinput_screen_height?: number
      }
    }
  | {
      command: 'configIos'
      udid: string
    }
  | {
      command: 'configMacos'
      window_id: number
    }
  | {
      command: 'uploadImage'
    }
  | {
      command: 'usePreset'
      preset: string
    }
  | {
      command: 'addTask'
      task: string
    }
  | {
      command: 'removeTask'
      key: string
    }
  | {
      command: 'configTask'
      key: string
      option: string
      value: undefined | string | string[] | Record<string, string>
    }
  | {
      command: 'revealInterface'
      dest?: InterfaceRevealOption
    }
  | {
      command: 'launch'
    }
  | {
      // return string
      command: 'translate'
      key: string
    }
  | {
      command: 'maa.evalTask'
      task: string
    }
  | {
      command: 'maa.evalExpr'
      expr: string
      host: string
    }
  | {
      command: 'maa.updateEvalConfig'
      config: EvalTaskConfig
    }
