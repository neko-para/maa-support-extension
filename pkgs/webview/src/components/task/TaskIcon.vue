<script setup lang="ts">
import { ref, watch } from 'vue'

import { useTaskContext } from './context'

const props = withDefaults(
  defineProps<{
    icon?: string
    size?: 'small' | 'medium'
  }>(),
  { size: 'small' }
)

const { interfaceLocaleVersion, resolveIcon, translate } = useTaskContext()
const src = ref<string | null>(null)

watch(
  () => [props.icon, interfaceLocaleVersion?.value] as const,
  async ([icon]) => {
    src.value = null
    if (!icon) {
      return
    }
    const value = icon.startsWith('$') ? await translate(icon) : icon
    if (!value || value.startsWith('$')) {
      return
    }
    if (/^data:/i.test(value)) {
      src.value = value
      return
    }
    if (!resolveIcon) {
      return
    }
    try {
      src.value = await resolveIcon(value)
    } catch {
      src.value = null
    }
  },
  { immediate: true }
)
</script>

<template>
  <img v-if="src" :src="src" :class="['task-icon', `is-${size}`]" alt="" draggable="false" />
</template>

<style scoped>
.task-icon {
  object-fit: contain;
  flex: 0 0 auto;
}

.task-icon.is-small {
  width: 16px;
  height: 16px;
}

.task-icon.is-medium {
  width: 20px;
  height: 20px;
}
</style>
