<script setup lang="ts">
import { NButton, NInput, NPopover } from 'naive-ui'
import { computed, ref } from 'vue'

import {
  type InputConfig,
  type InputItem,
  type OptionTrace,
  type TaskConfig
} from '@nekosu/maa-pipeline-manager/logic'

import { t } from '../../utils/locale'
import LocaleText from './LocaleText.vue'
import TaskDescriptionPopover from './TaskDescriptionPopover.vue'
import { useTaskContext } from './context'
import { useTranslatedText } from './useTranslatedText'

const { send } = useTaskContext()

const props = defineProps<{
  taskKey: string
  task: TaskConfig
  opt: OptionTrace
  item: InputItem
  fullConfig?: InputConfig
}>()

const label = useTranslatedText(() => props.item.label)

const optValue = computed(() => {
  return props.fullConfig?.[props.item.name]
})

const defaultValue = computed(() => {
  return props.item.default
})

const effectiveValue = computed(() => {
  return optValue.value ?? defaultValue.value
})

const cache = ref<string | null>(null)

let timer: number | null = null
let flushTimer: number | null = null

const inputValue = computed<string | null>({
  get() {
    return cache.value ?? optValue.value ?? null
  },
  set(v) {
    if (v === null) {
      return
    }

    if (timer !== null) {
      clearTimeout(timer)
      timer = null
    }
    if (flushTimer !== null) {
      clearTimeout(flushTimer)
      flushTimer = null
    }
    cache.value = v
    timer = setTimeout(() => {
      timer = null
      send({
        command: 'configTask',
        key: props.taskKey,
        option: props.opt.name,
        value: {
          ...(props.fullConfig ?? {}),
          [props.item.name]: v
        }
      })
      flushTimer = setTimeout(() => {
        flushTimer = null
        cache.value = null
      }, 500) as unknown as number
    }, 500) as unknown as number
  }
})

function clearOption() {
  if (timer !== null) {
    clearTimeout(timer)
    timer = null
  }

  cache.value = null
  const cfg = {
    ...(props.fullConfig ?? {})
  }
  delete cfg[props.item.name]
  send({
    command: 'configTask',
    key: props.taskKey,
    option: props.opt.name,
    value: cfg
  })
}

function revealInput(name: string) {
  send({
    command: 'revealInterface',
    dest: {
      type: 'input',
      option: props.opt.name,
      name
    }
  })
}

const verifyReg = computed(() => {
  if (props.item.verify) {
    try {
      return new RegExp(props.item.verify)
    } catch {
      return null
    }
  }
  return null
})

const status = computed<undefined | 'error'>(() => {
  if (!verifyReg.value) {
    return undefined
  }
  return verifyReg.value.test(effectiveValue.value ?? '') ? undefined : 'error'
})
</script>

<template>
  <div class="task-input-item">
    <div class="task-input-label">
      <n-popover trigger="hover" :disabled="!item.label && !item.description">
        <template #trigger>
          <n-button text class="task-input-name" @click="revealInput(item.name)">
            {{ label || item.name }}
          </n-button>
        </template>

        <div class="task-input-popover">
          <div class="task-input-raw-name">{{ item.name }}</div>
          <locale-text :text="item.label"></locale-text>
          <locale-text :text="item.description"></locale-text>
        </div>
      </n-popover>
      <task-description-popover
        v-if="item.description"
        :text="item.description"
        :title="label || item.name"
      ></task-description-popover>
    </div>
    <n-input
      v-model:value="inputValue"
      :placeholder="optValue !== undefined ? '' : defaultValue"
      :status="status"
      size="small"
      class="task-input-control"
    ></n-input>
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
</template>

<style scoped>
.task-input-item {
  display: flex;
  align-items: center;
  gap: 6px;
  min-height: 26px;
}

.task-input-label {
  display: flex;
  flex-direction: column;
  min-width: 96px;
  max-width: 180px;
}

.task-input-name {
  align-self: flex-start;
  font-size: 12px;
  font-weight: 500;
}

.task-input-control {
  flex: 1;
  min-width: 140px;
  max-width: 360px;
}

.task-option-reset {
  color: var(--vscode-descriptionForeground, gray);
  font-size: 14px;
  line-height: 1;
}

.task-input-popover {
  max-width: 360px;
  font-size: 12px;
}

.task-input-raw-name {
  margin-bottom: 4px;
  color: var(--vscode-descriptionForeground, gray);
  font-family: var(--vscode-editor-font-family, monospace);
  font-size: 11px;
}
</style>
