import { type Ref, ref, watch } from 'vue'

import { useTaskContext } from './context'

/** 把 interface 中可能是 `$locale.key` 的 label/description 解析成当前语言文本 */
export function useTranslatedText(source: Ref<string | undefined> | (() => string | undefined)) {
  const { interfaceLocaleVersion, translate } = useTaskContext()
  const text = ref('')

  watch(
    () =>
      [
        typeof source === 'function' ? source() : source.value,
        interfaceLocaleVersion?.value
      ] as const,
    async ([value]) => {
      text.value = value ? await translate(value) : ''
    },
    { immediate: true }
  )

  return text
}
