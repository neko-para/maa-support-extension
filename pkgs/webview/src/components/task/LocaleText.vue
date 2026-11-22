<script setup lang="ts">
import { ref, watch } from 'vue'

import { useTaskContext } from './context'

const props = withDefaults(
  defineProps<{
    text?: string
  }>(),
  { text: '' }
)

const { translate } = useTaskContext()
const realText = ref<string>(props.text)

watch(
  () => props.text,
  async val => {
    realText.value = val
    const resolved = await translate(val)
    realText.value = resolved.startsWith('$') ? '' : resolved
  },
  {
    immediate: true
  }
)
</script>

<template>
  <div style="max-width: 80vw" v-html="realText"></div>
</template>
