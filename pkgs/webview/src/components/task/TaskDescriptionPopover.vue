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
  { width: 0 }
)

/** 描述里是否有需要宽版展示的图/表 */
const hasMedia = computed(() => /!\[[^\]]*\]\(|<img\b|<table\b|<video\b/i.test(props.text ?? ''))

// 宽度按内容估算：没有图表的说明用窄版，避免右侧留一大块空白；
// 有图/表时才放宽，但仍受面板宽度限制
const popoverWidth = computed(() => {
  const max = Math.max(320, Math.round(window.innerWidth * 0.8))
  if (props.width > 0) {
    return Math.min(props.width, max)
  }
  if (hasMedia.value) {
    return Math.min(960, max)
  }
  const length = (props.text ?? '').length
  const estimated = length <= 120 ? 400 : length <= 320 ? 520 : 640
  return Math.min(estimated, max)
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
