<script setup lang="ts">
import { NButton, NSelect } from 'naive-ui'
import { computed } from 'vue'

import {
  type OptionTrace,
  type SelectOption,
  type TaskConfig,
  resolveOptionConfig,
  resolveSelect
} from '@nekosu/maa-pipeline-manager/logic'

import { t } from '../../utils/locale'
import TaskDescriptionPopover from './TaskDescriptionPopover.vue'
import TaskIcon from './TaskIcon.vue'
import TaskOptionHeader from './TaskOptionHeader.vue'
import { useTaskContext } from './context'
import { useCaseLabels } from './useCaseLabels'

const props = withDefaults(
  defineProps<{
    task: TaskConfig
    opt: OptionTrace
    optMeta: SelectOption
    depth?: number
  }>(),
  { depth: 0 }
)

const { send } = useTaskContext()
const caseLabels = useCaseLabels(() => props.optMeta)

const optValue = computed(() => {
  return resolveOptionConfig(props.task, props.opt.name, 'select')
})

const defaultValue = computed(() => {
  return props.optMeta.default_case ?? props.optMeta.cases?.[0]?.name
})

const defaultLabel = computed(() => {
  const name = defaultValue.value
  return name ? (caseLabels.value[name] ?? name) : ''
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
      <n-select
        class="task-option-select"
        :options="
          optMeta.cases?.map(cs => ({
            value: cs.name,
            label: caseLabels[cs.name] ?? cs.name
          })) ?? []
        "
        :value="optValue ?? null"
        @update:value="
          value => {
            configTask(value)
          }
        "
        :placeholder="optValue !== undefined ? '' : defaultLabel"
        size="small"
      ></n-select>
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
  max-width: 420px;
}

.task-option-select {
  flex: 1;
  min-width: 160px;
  max-width: 360px;
}

.task-option-reset {
  color: var(--vscode-descriptionForeground, gray);
  font-size: 14px;
  line-height: 1;
}
</style>
