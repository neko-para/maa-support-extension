<script setup lang="ts">
import { NButton, NPopover } from 'naive-ui'
import { computed } from 'vue'

import type { OptionBase, OptionTrace } from '@nekosu/maa-pipeline-manager/logic'

import { t } from '../../utils/locale'
import LocaleText from './LocaleText.vue'
import TaskDescriptionPopover from './TaskDescriptionPopover.vue'
import TaskIcon from './TaskIcon.vue'
import { useTaskContext } from './context'
import { useTranslatedText } from './useTranslatedText'

const props = withDefaults(
  defineProps<{
    opt: OptionTrace
    optMeta: OptionBase
    depth?: number
  }>(),
  { depth: 0 }
)

const { interfaceJson, send } = useTaskContext()
const label = useTranslatedText(() => props.optMeta.label)
const originLabel = useTranslatedText(() =>
  props.opt.from === 'option' ? interfaceJson.value.option?.[props.opt.origin]?.label : ''
)

const displayName = computed(() => label.value || props.opt.name)
const showSource = computed(() => props.opt.from === 'option')
const sourceText = computed(() => {
  switch (props.opt.from) {
    case 'global':
      return t('maa.task.config.option-source.global')
    case 'controller':
      return t('maa.task.config.option-source.controller', props.opt.origin)
    case 'resource':
      return t('maa.task.config.option-source.resource', props.opt.origin)
    case 'option':
      return t('maa.task.config.option-source.option', originLabel.value || props.opt.origin)
    case 'preset':
      return t('maa.task.config.option-source.preset', props.opt.origin)
    default:
      return ''
  }
})

function revealOption() {
  send({
    command: 'revealInterface',
    dest: {
      type: 'option',
      option: props.opt.name
    }
  })
}

function revealSource() {
  if (props.opt.from === 'option') {
    send({
      command: 'revealInterface',
      dest: {
        type: 'option_ref',
        trace: props.opt
      }
    })
    return
  }
  revealOption()
}
</script>

<template>
  <div
    class="task-option"
    :class="{ 'is-dependent': depth > 0 }"
    :style="{ paddingLeft: `${depth * 18}px` }"
  >
    <div class="task-option-title">
      <span v-if="depth > 0" class="task-option-branch">↳</span>
      <task-icon v-if="optMeta.icon" :icon="optMeta.icon" size="small"></task-icon>
      <n-popover trigger="hover" :disabled="!optMeta.label">
        <template #trigger>
          <n-button text class="task-option-name" @click="revealOption">
            {{ displayName }}
          </n-button>
        </template>

        <div class="task-option-popover">
          <div class="task-option-raw-name">{{ opt.name }}</div>
          <div v-if="opt.from !== 'task'" class="task-option-source-line">{{ sourceText }}</div>
          <locale-text :text="optMeta.label"></locale-text>
        </div>
      </n-popover>
      <task-description-popover
        v-if="optMeta.description"
        :text="optMeta.description"
        :title="displayName"
      ></task-description-popover>
      <n-button v-if="showSource" text class="task-option-source" @click="revealSource">
        {{ sourceText }}
      </n-button>
    </div>
    <div class="task-option-body">
      <slot></slot>
    </div>
  </div>
</template>

<style scoped>
.task-option {
  padding-top: 4px;
  padding-bottom: 2px;
}

.task-option-title {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  min-width: 0;
  min-height: 22px;
}

.task-option-branch {
  color: var(--vscode-descriptionForeground, gray);
  font-size: 11px;
  line-height: 1;
}

.task-option-name {
  max-width: 100%;
  font-size: 12px;
  font-weight: 500;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.task-option-source {
  color: var(--vscode-descriptionForeground, gray);
  font-size: 10px;
  font-weight: 400;
}

.task-option-body {
  margin-top: 4px;
}

.task-option-popover {
  max-width: 360px;
  font-size: 12px;
}

.task-option-raw-name {
  margin-bottom: 4px;
  color: var(--vscode-descriptionForeground, gray);
  font-family: var(--vscode-editor-font-family, monospace);
  font-size: 11px;
}

.task-option-source-line {
  margin-bottom: 4px;
  color: var(--vscode-descriptionForeground, gray);
  font-size: 11px;
}
</style>
