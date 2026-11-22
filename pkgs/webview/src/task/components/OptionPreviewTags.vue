<script setup lang="ts">
import { NFlex, NTag } from 'naive-ui'

import type { TaskConfig } from '@nekosu/maa-pipeline-manager/logic'

import { useTaskSummary } from '../../components/task/useTaskSummary'

const props = defineProps<{
  task: TaskConfig
}>()

const items = useTaskSummary(() => props.task)
</script>

<template>
  <n-flex v-if="items.length > 0" :size="4" class="option-preview-tags">
    <n-tag
      v-for="(item, index) in items"
      :key="index"
      size="small"
      :bordered="false"
      :title="`${item.label}: ${item.value}`"
    >
      {{ item.label }}: {{ item.value }}
    </n-tag>
  </n-flex>
</template>

<style scoped>
.option-preview-tags {
  row-gap: 4px;
  min-width: 0;
  max-width: 100%;
}

.option-preview-tags :deep(.n-tag) {
  max-width: 100%;
}

.option-preview-tags :deep(.n-tag__content) {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
