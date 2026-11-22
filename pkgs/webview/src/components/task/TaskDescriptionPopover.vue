<script setup lang="ts">
import InfoOutlined from '@vicons/material/es/InfoOutlined'
import { NButton, NIcon, NPopover } from 'naive-ui'
import { computed } from 'vue'

import { t } from '../../utils/locale'
import TaskDescription from './TaskDescription.vue'

const props = withDefaults(
  defineProps<{
    text?: string
    title?: string
    width?: number
  }>(),
  { width: 960 }
)

const popoverWidth = computed(() => {
  return Math.min(props.width, Math.max(320, Math.round(window.innerWidth * 0.8)))
})
</script>

<template>
  <n-popover v-if="text" trigger="click" placement="right" :width="popoverWidth">
    <template #trigger>
      <n-button
        text
        class="task-description-trigger"
        :title="t('maa.task.config.show-description')"
      >
        <n-icon><info-outlined /></n-icon>
      </n-button>
    </template>

    <div class="task-description-popover">
      <div v-if="title" class="task-description-title">{{ title }}</div>
      <task-description :text="text"></task-description>
    </div>
  </n-popover>
</template>

<style scoped>
.task-description-trigger {
  color: var(--vscode-descriptionForeground, gray);
  font-size: 13px;
  line-height: 1;
  vertical-align: middle;
}

.task-description-trigger:hover {
  color: var(--vscode-textLink-foreground, #3794ff);
}

.task-description-popover {
  max-height: 70vh;
  overflow: auto;
}

.task-description-title {
  margin-bottom: 6px;
  color: var(--vscode-foreground, inherit);
  font-size: 12px;
  font-weight: 600;
}
</style>
