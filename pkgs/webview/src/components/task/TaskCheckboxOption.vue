<script setup lang="ts">
import { NButton, NCheckbox, NFlex, NPopover } from 'naive-ui'
import { computed } from 'vue'

import {
  type CheckboxOption,
  type OptionTrace,
  type TaskConfig,
  resolveOptionConfig
} from '@nekosu/maa-pipeline-manager/logic'

import { t } from '../../utils/locale'
import LocaleText from './LocaleText.vue'
import TaskDescription from './TaskDescription.vue'
import TaskIcon from './TaskIcon.vue'
import TaskOptionHeader from './TaskOptionHeader.vue'
import { useTaskContext } from './context'
import { useCaseLabels } from './useCaseLabels'

const props = withDefaults(
  defineProps<{
    task: TaskConfig
    opt: OptionTrace
    optMeta: CheckboxOption
    depth?: number
  }>(),
  { depth: 0 }
)

const { send } = useTaskContext()
const caseLabels = useCaseLabels(() => props.optMeta)

const optValue = computed(() => {
  return resolveOptionConfig(props.task, props.opt.name, 'checkbox')
})

const defaultValue = computed(() => {
  return props.optMeta.default_case ?? []
})

const effectiveValue = computed(() => {
  return optValue.value ?? defaultValue.value
})

function revealCase(name: string) {
  send({
    command: 'revealInterface',
    dest: {
      type: 'case',
      option: props.opt.name,
      case: name
    }
  })
}

function configTask(name: string, value: boolean) {
  if (!props.task.__key) {
    return
  }
  const values = new Set(effectiveValue.value)
  if (value) {
    values.add(name)
  } else {
    values.delete(name)
  }
  send({
    command: 'configTask',
    key: props.task.__key,
    option: props.opt.name,
    value: [...values]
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
      <n-flex align="center" class="task-option-checkboxes">
        <template v-for="caseMeta in optMeta.cases" :key="caseMeta.name">
          <task-icon v-if="caseMeta.icon" :icon="caseMeta.icon" size="small"></task-icon>
          <n-checkbox
            size="small"
            :checked="effectiveValue.includes(caseMeta.name)"
            @update:checked="
              val => {
                configTask(caseMeta.name, val)
              }
            "
          >
          </n-checkbox>

          <n-popover trigger="hover" :disabled="!caseMeta.label && !caseMeta.description">
            <template #trigger>
              <n-button @click="revealCase(caseMeta.name)" text>
                {{ caseLabels[caseMeta.name] ?? caseMeta.name }}
              </n-button>
            </template>

            <locale-text :text="caseMeta.label"></locale-text>
            <task-description
              v-if="caseMeta.description"
              :text="caseMeta.description"
            ></task-description>
          </n-popover>
        </template>
      </n-flex>
      <n-button
        v-if="optValue !== undefined"
        text
        class="task-option-reset"
        :title="t('maa.task.config.reset-option')"
        @click="clearOption"
      >
        ↺
      </n-button>
    </div>
  </task-option-header>
</template>

<style scoped>
.task-option-control {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.task-option-checkboxes {
  row-gap: 4px;
}

.task-option-reset {
  color: var(--vscode-descriptionForeground, gray);
  font-size: 14px;
  line-height: 1;
}
</style>
