<script setup lang="ts">
import AddOutlined from '@vicons/material/es/AddOutlined'
import BookmarkBorderOutlined from '@vicons/material/es/BookmarkBorderOutlined'
import DeleteOutlineOutlined from '@vicons/material/es/DeleteOutlineOutlined'
import ExpandLessOutlined from '@vicons/material/es/ExpandLessOutlined'
import ExpandMoreOutlined from '@vicons/material/es/ExpandMoreOutlined'
import { NButton, NFlex, NIcon, NPopselect, useDialog, useMessage } from 'naive-ui'
import type { SelectMixedOption } from 'naive-ui/es/select/src/interface'
import { computed } from 'vue'

import type { TaskActionResult } from '@nekosu/maa-types'

import Tooltip from '../../components/AppTooltip.vue'
import { useLabelMap } from '../../components/task/useCaseLabels'
import { t } from '../../utils/locale'
import { buildTaskOptions } from '../../utils/task'
import { ipc } from '../ipc'
import { ctrlRtBase, expandedKeys, interfaceJson, resRt, setAllExpanded, tasks } from '../state'

const emit = defineEmits<{
  openAdd: []
}>()

const message = useMessage()
const dialog = useDialog()

const taskKeys = computed(() => {
  return tasks.value
    .filter(task => {
      return (
        buildTaskOptions(task, interfaceJson.value, ctrlRtBase.value, resRt.value.rt).length > 0
      )
    })
    .map(task => task.__key)
    .filter((key): key is string => !!key)
})

const allExpanded = computed(() => {
  return taskKeys.value.length > 0 && taskKeys.value.every(key => expandedKeys.value.has(key))
})

const presets = computed(() => {
  return interfaceJson.value.preset ?? []
})

const presetLabels = useLabelMap(() =>
  presets.value.map(info => ({ id: info.name, label: info.label }))
)

const presetOptions = computed<SelectMixedOption[]>(() => {
  return presets.value.map(info => {
    return {
      value: info.name,
      label: presetLabels.value[info.name] || info.name
    }
  })
})

async function runAction(data: Parameters<typeof ipc.call>[0]) {
  const result = (await ipc.call(data)) as TaskActionResult
  if (!result.ok) {
    message.error(result.error)
  }
  return result
}

function toggleExpandAll() {
  setAllExpanded(taskKeys.value, !allExpanded.value)
}

function clearTasks() {
  if (tasks.value.length === 0) {
    return
  }
  dialog.warning({
    title: t('maa.task.config.confirm-clear-title'),
    content: t('maa.task.config.confirm-clear'),
    positiveText: t('maa.task.config.confirm'),
    negativeText: t('maa.task.config.cancel'),
    onPositiveClick: async () => {
      await runAction({ command: 'clearTasks' })
    }
  })
}

function applyPreset(value: string) {
  dialog.warning({
    title: t('maa.task.config.confirm-preset-title'),
    content: t('maa.task.config.confirm-preset', value),
    positiveText: t('maa.task.config.confirm'),
    negativeText: t('maa.task.config.cancel'),
    onPositiveClick: async () => {
      await runAction({ command: 'usePreset', preset: value })
    }
  })
}
</script>

<template>
  <div class="task-toolbar">
    <n-flex :size="2" align="center" class="task-actions">
      <tooltip trigger="hover">
        <template #trigger>
          <n-button
            quaternary
            circle
            size="small"
            :title="t('maa.task.config.add-task')"
            @click="emit('openAdd')"
          >
            <n-icon><add-outlined /></n-icon>
          </n-button>
        </template>
        {{ t('maa.task.config.add-task') }}
      </tooltip>
      <tooltip trigger="hover">
        <template #trigger>
          <n-button
            quaternary
            circle
            size="small"
            :disabled="taskKeys.length === 0"
            :title="
              allExpanded ? t('maa.task.config.collapse-all') : t('maa.task.config.expand-all')
            "
            @click="toggleExpandAll"
          >
            <n-icon>
              <expand-less-outlined v-if="allExpanded" />
              <expand-more-outlined v-else />
            </n-icon>
          </n-button>
        </template>
        {{ allExpanded ? t('maa.task.config.collapse-all') : t('maa.task.config.expand-all') }}
      </tooltip>
      <tooltip trigger="hover">
        <template #trigger>
          <n-button
            quaternary
            circle
            size="small"
            :disabled="tasks.length === 0"
            :title="t('maa.task.config.clear')"
            @click="clearTasks"
          >
            <n-icon><delete-outline-outlined /></n-icon>
          </n-button>
        </template>
        {{ t('maa.task.config.clear') }}
      </tooltip>
      <n-popselect
        :options="presetOptions"
        size="small"
        scrollable
        :disabled="presets.length === 0"
        @update:value="applyPreset"
      >
        <n-button
          quaternary
          circle
          size="small"
          :disabled="presets.length === 0"
          :title="t('maa.task.config.preset')"
        >
          <n-icon><bookmark-border-outlined /></n-icon>
        </n-button>
      </n-popselect>
    </n-flex>
    <div class="task-count">{{ t('maa.task.config.task-count', String(tasks.length)) }}</div>
  </div>
</template>

<style scoped>
.task-toolbar {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  padding-bottom: 6px;
  border-bottom: 1px solid
    var(--vscode-editorWidget-border, var(--vscode-panel-border, transparent));
}

.task-actions {
  flex-wrap: wrap;
}

.task-count {
  margin-left: auto;
  color: var(--vscode-descriptionForeground, inherit);
  font-size: 12px;
  white-space: nowrap;
}
</style>
