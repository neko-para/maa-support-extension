import {
  type CheckboxOption,
  type ControllerRuntimeBase,
  type Interface,
  type InterfaceConfig,
  type OptionTrace,
  type ResourceRuntime,
  type Task,
  type TaskConfig,
  buildOption,
  resolveCheckbox,
  resolveOptionConfig,
  resolveSelect
} from '@nekosu/maa-pipeline-manager/logic'

export type TaskSummaryItem = {
  name: string
  value: string
}

export function findTaskMeta(interfaceJson: Interface | undefined, name: string): Task | undefined {
  return interfaceJson?.task?.find(info => info.name === name)
}

export function isTaskCompatible(
  interfaceJson: Interface | undefined,
  config: InterfaceConfig | undefined,
  task: { name: string }
) {
  const meta = findTaskMeta(interfaceJson, task.name)
  if (!meta) {
    return false
  }
  const controller = config?.controller ?? ''
  if (meta.controller && controller !== '$fixed' && !meta.controller.includes(controller)) {
    return false
  }
  if (meta.resource && !meta.resource.includes(config?.resource ?? '')) {
    return false
  }
  return true
}

export function filterCompatibleTasks(
  interfaceJson: Interface | undefined,
  config: InterfaceConfig | undefined
) {
  return (interfaceJson?.task ?? []).filter(task => isTaskCompatible(interfaceJson, config, task))
}

function summaryValue(
  task: TaskConfig,
  opt: OptionTrace,
  interfaceJson: Interface
): TaskSummaryItem | null {
  const meta = interfaceJson.option?.[opt.name]
  if (!meta) {
    return null
  }
  if (meta.type === 'checkbox') {
    const values = resolveCheckbox(task, opt.name, meta as CheckboxOption) ?? []
    return values.length > 0
      ? { name: opt.name, value: values.map(value => value.name).join(', ') }
      : null
  }
  if (meta.type === 'input') {
    const values = resolveOptionConfig(task, opt.name, 'input') ?? {}
    const entries = Object.entries(values)
    return entries.length > 0
      ? { name: opt.name, value: entries.map(([key, value]) => `${key}=${value}`).join(', ') }
      : null
  }
  const effective = resolveSelect(task, opt.name, meta)
  return effective ? { name: opt.name, value: effective.name } : null
}

export function buildTaskOptions(
  task: TaskConfig,
  interfaceJson: Interface | undefined,
  ctrlRtBase: ControllerRuntimeBase | null | undefined,
  resRt: ResourceRuntime | undefined
): OptionTrace[] {
  if (!interfaceJson || !ctrlRtBase || !resRt) {
    return []
  }
  const options = buildOption(interfaceJson, task, ctrlRtBase, resRt)
  return typeof options === 'string' ? [] : options
}

export function summarizeTask(
  task: TaskConfig,
  interfaceJson: Interface | undefined,
  ctrlRtBase: ControllerRuntimeBase | null | undefined,
  resRt: ResourceRuntime | undefined
): TaskSummaryItem[] {
  if (!interfaceJson) {
    return []
  }
  const options = buildTaskOptions(task, interfaceJson, ctrlRtBase, resRt)
  const result: TaskSummaryItem[] = []
  for (const opt of options) {
    const item = summaryValue(task, opt, interfaceJson)
    if (item) {
      result.push(item)
    }
  }
  return result
}

/** 原生 HTML5 拖拽的移动语义：把 from 移到 to 的前/后 */
export function moveKey(keys: string[], from: number, to: number, before: boolean) {
  if (from < 0 || from >= keys.length || to < 0 || to >= keys.length || from === to) {
    return [...keys]
  }
  const result = [...keys]
  const [moved] = result.splice(from, 1)
  const index = from < to ? to - 1 + (before ? 0 : 1) : to + (before ? 0 : 1)
  result.splice(index, 0, moved)
  return result
}
