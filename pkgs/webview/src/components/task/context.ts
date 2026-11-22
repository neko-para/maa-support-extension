import { type ComputedRef, type InjectionKey, type Ref, inject, provide } from 'vue'

import type {
  ControllerRuntimeBase,
  Interface,
  ResourceRuntime
} from '@nekosu/maa-pipeline-manager/logic'
import type { InterfaceRevealOption, TaskResolvedDescription } from '@nekosu/maa-types'

export type TaskContextMessage =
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

export type TaskTranslator = (key?: string) => Promise<string>

export type TaskContext = {
  interfaceJson: Ref<Interface>
  interfaceLocaleVersion?: ComputedRef<number> | Ref<number>
  ctrlRtBase: ComputedRef<ControllerRuntimeBase | null> | Ref<ControllerRuntimeBase | null>
  resRt:
    | ComputedRef<{ rt?: ResourceRuntime; err?: string }>
    | Ref<{ rt?: ResourceRuntime; err?: string }>
  send: (data: TaskContextMessage) => void
  translate: TaskTranslator
  resolveIcon?: (path: string) => Promise<string | null>
  resolveAsset?: (path: string, base?: string) => Promise<string | null>
  resolveDescription?: (text: string) => Promise<TaskResolvedDescription>
}

export const taskContextKey: InjectionKey<TaskContext> = Symbol('taskContext')

export function provideTaskContext(context: TaskContext) {
  provide(taskContextKey, context)
}

export function useTaskContext() {
  const context = inject(taskContextKey)
  if (!context) {
    throw new Error('task context is not provided')
  }
  return context
}
