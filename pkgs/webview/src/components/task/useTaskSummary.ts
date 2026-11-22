import { type Ref, ref, watch } from 'vue'

import type { TaskConfig } from '@nekosu/maa-pipeline-manager/logic'

import { t } from '../../utils/locale'
import { type TaskOptionSummary, summarizeTaskOptions } from '../../utils/task'
import { useTaskContext } from './context'
import { resolveLabel } from './labelCache'

export type TaskSummaryDisplay = {
  label: string
  value: string
}

const yesNames = new Set(['yes', 'y'])
const noNames = new Set(['no', 'n'])

/** switch 的取值是协议层的 Yes/No，没有 case label 时回退本地化的开/关 */
function switchFallback(name: string) {
  const key = name.toLowerCase()
  if (yesNames.has(key)) {
    return t('maa.task.config.switch-on')
  }
  if (noNames.has(key)) {
    return t('maa.task.config.switch-off')
  }
  return name
}

/**
 * 任务选项摘要（已翻译）。
 * 选项名、case 取值都走 `$locale` 解析，语言包异步加载完成后自动重试。
 */
export function useTaskSummary(
  task: Ref<TaskConfig> | (() => TaskConfig | undefined),
  enabled: Ref<boolean> | (() => boolean) = () => true
) {
  const { ctrlRtBase, interfaceJson, interfaceLocaleVersion, resRt, translate } = useTaskContext()
  const items = ref<TaskSummaryDisplay[]>([])
  let token = 0

  const currentTask = () => (typeof task === 'function' ? task() : task.value)
  const isEnabled = () => (typeof enabled === 'function' ? enabled() : enabled.value)
  const version = () => interfaceLocaleVersion?.value ?? 0
  const label = (raw?: string) => resolveLabel(translate, version(), raw)

  async function formatValue(item: TaskOptionSummary): Promise<string> {
    if (item.checkbox) {
      return (
        await Promise.all(
          item.checkbox.map(async entry => (await label(entry.label)) || entry.name)
        )
      ).join(', ')
    }
    if (item.inputs) {
      return (
        await Promise.all(
          item.inputs.map(
            async entry => `${(await label(entry.label)) || entry.name}=${entry.value}`
          )
        )
      ).join(', ')
    }
    const caseText = await label(item.valueLabel)
    if (caseText) {
      return caseText
    }
    return item.kind === 'switch' ? switchFallback(item.valueName ?? item.value) : item.value
  }

  async function load() {
    const current = ++token
    const config = currentTask()
    if (!config || !isEnabled()) {
      items.value = []
      return
    }
    const raw = summarizeTaskOptions(config, interfaceJson.value, ctrlRtBase.value, resRt.value.rt)
    const display: TaskSummaryDisplay[] = []
    for (const item of raw) {
      display.push({
        label: (await label(item.optionLabel)) || item.option,
        value: await formatValue(item)
      })
    }
    if (current === token) {
      items.value = display
    }
  }

  watch(
    [
      () => currentTask(),
      () => isEnabled(),
      () => version(),
      () => interfaceJson.value,
      () => ctrlRtBase.value,
      () => resRt.value.rt
    ],
    load,
    { immediate: true }
  )

  return items
}
