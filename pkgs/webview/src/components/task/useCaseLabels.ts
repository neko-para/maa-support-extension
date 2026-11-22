import { type Ref, ref, watch } from 'vue'

import type { OptionBase } from '@nekosu/maa-pipeline-manager/logic'

import { useTaskContext } from './context'
import { resolveLabel } from './labelCache'

type LabelEntry = { id: string; label?: string }

/**
 * 把一组带 `$locale` label 的条目解析成 id → 展示文案。
 * 翻译缺失时返回空串（调用方回退 name，符合 PI 协议的「未设置则显示 name」）。
 */
export function useLabelMap(entries: Ref<LabelEntry[]> | (() => LabelEntry[])) {
  const { interfaceLocaleVersion, translate } = useTaskContext()
  const labels = ref<Record<string, string>>({})

  const currentEntries = () => (typeof entries === 'function' ? entries() : entries.value)
  const version = () => interfaceLocaleVersion?.value ?? 0

  async function load() {
    const items = currentEntries()
    const resolved = await Promise.all(
      items.map(
        async item => [item.id, await resolveLabel(translate, version(), item.label)] as const
      )
    )
    labels.value = Object.fromEntries(resolved)
  }

  watch([() => currentEntries(), () => version()], load, { immediate: true })

  return labels
}

type CaseMeta = { name: string; label?: string }

/** 选项 case 的展示文案（name → 文案）；没有 label 的 case 保持原样（例如协议层 Yes/No） */
export function useCaseLabels(
  optMeta: Ref<OptionBase | undefined> | (() => OptionBase | undefined)
) {
  const { interfaceLocaleVersion, translate } = useTaskContext()
  const labels = ref<Record<string, string>>({})

  const currentMeta = () => (typeof optMeta === 'function' ? optMeta() : optMeta.value)
  const version = () => interfaceLocaleVersion?.value ?? 0

  async function load() {
    const meta = currentMeta() as (OptionBase & { cases?: CaseMeta[] }) | undefined
    const cases = meta?.cases ?? []
    const entries = await Promise.all(
      cases.map(async item => {
        const text = await resolveLabel(translate, version(), item.label)
        return [item.name, text || item.name] as const
      })
    )
    labels.value = Object.fromEntries(entries)
  }

  watch([() => currentMeta(), () => version()], load, { immediate: true })

  return labels
}
