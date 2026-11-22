<script setup lang="ts">
import { NButton, NSwitch } from 'naive-ui'
import { computed } from 'vue'

import {
  type OptionTrace,
  type SwitchOption,
  type TaskConfig,
  resolveOptionConfig,
  resolveSelect
} from '@nekosu/maa-pipeline-manager/logic'

import { t } from '../../utils/locale'
import TaskDescriptionPopover from './TaskDescriptionPopover.vue'
import TaskIcon from './TaskIcon.vue'
import TaskOptionHeader from './TaskOptionHeader.vue'
import { useTaskContext } from './context'

const props = withDefaults(
  defineProps<{
    task: TaskConfig
    opt: OptionTrace
    optMeta: SwitchOption
    depth?: number
  }>(),
  { depth: 0 }
)

const { send } = useTaskContext()

const optValue = computed(() => {
  return resolveOptionConfig(props.task, props.opt.name, 'switch')
})

const defaultValue = computed(() => {
  return props.optMeta.default_case ?? props.optMeta.cases?.[0]?.name
})

const effectiveCase = computed(() => {
  return resolveSelect(props.task, props.opt.name, props.optMeta)
})

function configTask(value: string) {
  if (!props.task.__key) {
    return
  }
  send({
    command: 'configTask',
    key: props.task.__key,
    option: props.opt.name,
    value
  })
}

function clearOption() {
  if (!props.task.__key) {
    return
  }

  send({
    command: 'configTask',
    key: props.task.__key,
    option: props.opt.name,
    value: undefined
  })
}
</script>

<template>
  <task-option-header :opt="opt" :opt-meta="optMeta" :depth="depth">
    <div class="task-option-control">
      <task-icon v-if="effectiveCase?.icon" :icon="effectiveCase.icon" size="small"></task-icon>
      <n-switch
        size="small"
        :value="(optValue ?? defaultValue) === 'Yes'"
        @update:value="
          value => {
            configTask(value ? 'Yes' : 'No')
          }
        "
      ></n-switch>
      <n-button
        v-if="optValue !== undefined"
        text
        class="task-option-reset"
        :title="t('maa.task.config.reset-option')"
        @click="clearOption"
      >
        ↺
      </n-button>
      <task-description-popover
        v-if="effectiveCase?.description"
        :text="effectiveCase.description"
        :title="effectiveCase.name"
      ></task-description-popover>
    </div>
  </task-option-header>
</template>

<style scoped>
.task-option-control {
  display: flex;
  align-items: center;
  gap: 6px;
}

.task-option-control :deep(.n-switch) {
  --n-rail-color: var(--vscode-editorWidget-border, rgba(128, 128, 128, 0.35));
  --n-rail-color-active: var(--vscode-button-background, #0e639c);
}

.task-option-reset {
  color: var(--vscode-descriptionForeground, gray);
  font-size: 14px;
  line-height: 1;
}
</style>
