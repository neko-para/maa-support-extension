<script setup lang="ts">
import { NFlex, NTag } from 'naive-ui'
import { computed } from 'vue'

import type { TaskConfig } from '@nekosu/maa-pipeline-manager/logic'

import { useTaskContext } from '../../components/task/context'
import { summarizeTask } from '../../utils/task'

const props = defineProps<{
  task: TaskConfig
}>()

const { interfaceJson, ctrlRtBase, resRt } = useTaskContext()

const items = computed(() => {
  return summarizeTask(props.task, interfaceJson.value, ctrlRtBase.value, resRt.value.rt)
})
</script>

<template>
  <n-flex v-if="items.length > 0" :size="4" class="option-preview-tags">
    <n-tag v-for="item in items" :key="item.name" size="small" :bordered="false">
      {{ item.name }}: {{ item.value }}
    </n-tag>
  </n-flex>
</template>

<style scoped>
.option-preview-tags {
  row-gap: 4px;
}
</style>
