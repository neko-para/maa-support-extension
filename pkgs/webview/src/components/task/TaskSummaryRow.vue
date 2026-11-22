<script setup lang="ts">
import { computed, toRef } from 'vue'

import type { TaskConfig } from '@nekosu/maa-pipeline-manager/logic'

import TaskIcon from './TaskIcon.vue'
import { useTaskContext } from './context'
import { useTaskSummary } from './useTaskSummary'
import { useTranslatedText } from './useTranslatedText'

const props = defineProps<{
  task: TaskConfig
  showSummary: boolean
}>()

const { interfaceJson } = useTaskContext()
const taskMeta = computed(() => {
  return interfaceJson.value.task?.find(info => info.name === props.task.name)
})
const label = useTranslatedText(() => taskMeta.value?.label)
const summary = useTaskSummary(
  toRef(props, 'task'),
  computed(() => props.showSummary)
)
</script>

<template>
  <div class="task-summary-row">
    <task-icon v-if="taskMeta?.icon" :icon="taskMeta.icon" size="small"></task-icon>
    <div class="task-summary-main">
      <div class="task-summary-name">{{ label || task.name }}</div>
      <div
        v-if="summary.length > 0"
        class="task-summary-options"
        :title="summary.map(item => `${item.label}: ${item.value}`).join(' · ')"
      >
        {{ summary.map(item => `${item.label}: ${item.value}`).join(' · ') }}
      </div>
    </div>
  </div>
</template>

<style scoped>
.task-summary-row {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  padding: 4px 8px;
  border-bottom: 1px solid var(--vscode-editorWidget-border);
  font-size: 12px;
}

.task-summary-row:last-child {
  border-bottom: none;
}

.task-summary-main {
  min-width: 0;
}

.task-summary-name {
  font-weight: 500;
}

.task-summary-options {
  margin-top: 2px;
  opacity: 0.75;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
