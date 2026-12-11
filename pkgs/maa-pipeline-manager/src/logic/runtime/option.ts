import { t } from '@nekosu/maa-locale'

import type {
  CheckboxConfig,
  CheckboxOption,
  ControllerRuntimeBase,
  InputConfig,
  Interface,
  ResourceRuntime,
  SelectConfig,
  SelectOption,
  SwitchOption,
  TaskConfig
} from '../types'

export type OptionTrace = {
  name: string
  from: 'global' | 'controller' | 'resource' | 'task' | 'option' | 'preset'
  origin: string
}

function isStringArray(arr?: unknown): arr is string[] {
  return Array.isArray(arr) && !arr.find(x => typeof x !== 'string')
}

function isStringStringObject(obj?: unknown): obj is Record<string, string> {
  return (
    typeof obj === 'object' && obj !== null && !Object.values(obj).find(x => typeof x !== 'string')
  )
}

export function resolveOptionConfig(
  task: TaskConfig,
  option: string,
  type: 'select' | 'switch'
): SelectConfig | undefined
export function resolveOptionConfig(
  task: TaskConfig,
  option: string,
  type: 'checkbox'
): CheckboxConfig | undefined
export function resolveOptionConfig(
  task: TaskConfig,
  option: string,
  type: 'input'
): InputConfig | undefined
export function resolveOptionConfig(
  task: TaskConfig,
  option: string,
  type: 'select' | 'checkbox' | 'input' | 'switch'
) {
  const val = task.option?.[option]
  switch (type) {
    case 'select':
    case 'switch':
      return typeof val === 'string' ? val : undefined

    case 'checkbox':
      return isStringArray(val) ? val : undefined

    case 'input':
      return isStringStringObject(val) ? val : undefined
  }
}

export function resolveSelect(
  task: TaskConfig,
  option: string,
  optMeta: SelectOption | SwitchOption
) {
  const cfg =
    resolveOptionConfig(task, option, 'select') ?? optMeta.default_case ?? optMeta.cases?.[0].name
  if (!cfg) {
    return null
  }

  return optMeta.cases?.find(x => x.name === cfg) ?? null
}

export function resolveCheckbox(task: TaskConfig, option: string, optMeta: CheckboxOption) {
  const cfg = resolveOptionConfig(task, option, 'checkbox') ?? optMeta.default_case ?? []
  return optMeta.cases?.filter(x => cfg.includes(x.name)) ?? null
}

export function buildOption(
  data: Interface,
  task: TaskConfig,
  ctrlRt: ControllerRuntimeBase,
  resRt: ResourceRuntime
): OptionTrace[] | string {
  const taskInfo = data.task?.find(x => x.name === task.name)

  if (!taskInfo) {
    return t('maa.pi.error.cannot-find-task', task.name)
  }

  const resolved: OptionTrace[] = []
  const resolvedOption = new Set<string>()

  // 深度优先（先序遍历）：子选项紧跟在父选项之后展开，保证
  // 1) 面板中嵌套项按层级归到父项下方，而不是堆到所有选项末尾；
  // 2) pipeline_override 的应用顺序为深度优先，子项覆盖父项、同级按定义顺序，
  //    且某一层级（global/controller/resource/task）的整棵子树完整排在其后层级之前。
  const visit = (opt: OptionTrace): string | undefined => {
    if (resolvedOption.has(opt.name)) {
      return
    }
    resolved.push(opt)
    resolvedOption.add(opt.name)

    const optMeta = data.option?.[opt.name]
    if (!optMeta) {
      return t('maa.pi.error.cannot-find-option-from', opt.name, opt.from, opt.origin)
    }

    if (
      ctrlRt.name !== '$fixed' &&
      optMeta.controller &&
      !optMeta.controller.includes(ctrlRt.name)
    ) {
      return
    }

    if (optMeta.resource && !optMeta.resource.includes(resRt.name)) {
      return
    }

    if (!optMeta.type || optMeta.type === 'select' || optMeta.type === 'switch') {
      const caseMeta = resolveSelect(task, opt.name, optMeta)
      if (!caseMeta) {
        return t('maa.pi.error.cannot-resolve-option', opt.name)
      }
      for (const sub of caseMeta.option ?? []) {
        const err = visit({
          name: sub,
          from: 'option',
          origin: opt.name
        })
        if (err) {
          return err
        }
      }
    } else if (optMeta.type === 'checkbox') {
      const caseMetas = resolveCheckbox(task, opt.name, optMeta)
      if (!caseMetas) {
        return t('maa.pi.error.cannot-resolve-option', opt.name)
      }
      for (const caseMeta of caseMetas) {
        for (const sub of caseMeta.option ?? []) {
          const err = visit({
            name: sub,
            from: 'option',
            origin: opt.name
          })
          if (err) {
            return err
          }
        }
      }
    }
  }

  const roots: OptionTrace[] = []

  for (const opt of data.global_option ?? []) {
    roots.push({
      name: opt,
      from: 'global',
      origin: ''
    })
  }

  for (const opt of ctrlRt.option ?? []) {
    roots.push({
      name: opt,
      from: 'controller',
      origin: ctrlRt.name
    })
  }

  for (const opt of resRt.option ?? []) {
    roots.push({
      name: opt,
      from: 'resource',
      origin: resRt.name
    })
  }

  for (const opt of taskInfo.option ?? []) {
    roots.push({
      name: opt,
      from: 'task',
      origin: taskInfo.name
    })
  }

  for (const root of roots) {
    const err = visit(root)
    if (err) {
      return err
    }
  }

  return resolved
}
