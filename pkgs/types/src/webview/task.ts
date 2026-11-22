import type { Interface, InterfaceConfig } from '@nekosu/maa-pipeline-manager'

import type { HostStateBase } from './base'
import type { InterfaceRevealOption, NativeSelectOption } from './control'

export type TaskConfigSummary = {
  id: string
  name: string
  order: number
  count: number
}

export type TaskActionResult = { ok: true } | { ok: false; error: string }

export type TaskResolvedDescription = {
  content: string
  /** Markdown/HTML 中相对图片、链接的解析基准（文件目录或 URL） */
  basePath?: string
}

export type TaskHostState = HostStateBase & {
  interface?: string[]
  activeInterface?: string
  refreshingInterface?: boolean
  // 激活配置的任务即镜像，供兼容过滤与选项渲染
  interfaceConfigJson?: InterfaceConfig
  taskConfigs?: TaskConfigSummary[]
  activeTaskConfig?: string
  /** interface 语言包加载版本；语言包异步加载完成后递增，供前端重试 $locale 翻译 */
  interfaceLocaleVersion?: number
  /** 无法解析、被跳过的 `mse-*.json` 文件名 */
  taskConfigErrors?: string[]
}

export type TaskHostToWeb =
  | {
      command: 'updateState'
      state: TaskHostState
    }
  | {
      command: 'updateInterface'
      interfaceJson: Interface
    }

export type TaskWebToHost =
  | {
      // return string | number | null
      command: 'showSelect'
      options: NativeSelectOption[]
    }
  | {
      // return string
      command: 'translate'
      key: string
    }
  | {
      // return string | null（data URL，或无法读取时 null）
      command: 'resolveIcon'
      path: string
    }
  | {
      // return string | null（data URL，或无法读取时 null）
      command: 'resolveAsset'
      path: string
      base?: string
    }
  | {
      // return TaskResolvedDescription（按 PI 协议解析后的 description；失败时回退原文）
      command: 'resolveDescription'
      text: string
    }
  // 配置级：写操作均返回 TaskActionResult
  | {
      command: 'createConfig'
      name: string
    }
  | {
      command: 'renameConfig'
      id: string
      name: string
    }
  | {
      command: 'duplicateConfig'
      id: string
    }
  | {
      command: 'deleteConfig'
      id: string
    }
  | {
      command: 'reorderConfigs'
      ids: string[]
    }
  | {
      command: 'switchConfig'
      id: string
    }
  // 任务级：作用于激活配置，写操作均返回 TaskActionResult
  | {
      command: 'addTask'
      task: string
    }
  | {
      command: 'addTasks'
      tasks: string[]
    }
  | {
      command: 'removeTask'
      key: string
    }
  | {
      command: 'removeTasks'
      keys: string[]
    }
  | {
      command: 'clearTasks'
    }
  | {
      command: 'reorderTasks'
      keys: string[]
    }
  | {
      command: 'configTask'
      key: string
      option: string
      value: undefined | string | string[] | Record<string, string>
    }
  | {
      command: 'usePreset'
      preset: string
    }
  | {
      // 只运行该任务一次（单任务 runtime），返回 TaskActionResult
      command: 'runTask'
      key: string
    }
  | {
      command: 'revealInterface'
      dest?: InterfaceRevealOption
    }
