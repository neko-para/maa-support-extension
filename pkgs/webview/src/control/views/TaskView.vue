<script setup lang="ts">
import { NButton, NCard, NFlex, NPopselect, NSelect, NTag, useDialog } from 'naive-ui'
import type { SelectMixedOption } from 'naive-ui/es/select/src/interface'
import { computed, ref } from 'vue'

import Tooltip from '../../components/AppTooltip.vue'
import TaskSummaryRow from '../../components/task/TaskSummaryRow.vue'
import { useLabelMap } from '../../components/task/useCaseLabels'
import { t } from '../../utils/locale'
import { ipc } from '../ipc'
import { canLaunch, hostState, interfaceJson } from '../state'

const dialog = useDialog()
const showSummary = ref(true)

const tasks = computed(() => hostState.value.interfaceConfigJson?.task ?? [])

const taskConfigOptions = computed<SelectMixedOption[]>(() => {
  return (hostState.value.taskConfigs ?? []).map(info => {
    return {
      value: info.id,
      label: `${info.name} (${info.count})`
    }
  })
})

const activeTaskConfig = computed(() => hostState.value.activeTaskConfig ?? null)

const presets = computed(() => interfaceJson.value.preset ?? [])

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

function launch() {
  ipc.send({
    command: 'launch'
  })
}

function openTaskConfig() {
  ipc.send({
    command: 'openTaskConfig'
  })
}

function switchTaskConfig(id: string) {
  ipc.send({
    command: 'selectTaskConfig',
    id
  })
}

function applyPreset(preset: string) {
  dialog.warning({
    title: t('maa.task.config.confirm-preset-title'),
    content: t('maa.task.config.confirm-preset', preset),
    positiveText: t('maa.task.config.confirm'),
    negativeText: t('maa.task.config.cancel'),
    onPositiveClick: () => {
      ipc.send({
        command: 'usePreset',
        preset
      })
    }
  })
}
</script>

<template>
  <n-card :title="t('maa.control.task.task')" size="small">
    <template #header-extra>
      <n-flex>
        <Tooltip trigger="hover">
          <template #trigger>
            <n-button :disabled="!canLaunch" size="small" type="primary" @click="launch">
              {{ t('maa.control.task.launch') }}
            </n-button>
          </template>
          {{ t('maa.control.tooltip.task-launch') }}
        </Tooltip>
        <Tooltip trigger="hover">
          <template #trigger>
            <n-button size="small" @click="openTaskConfig">
              {{ t('maa.control.task.edit') }}
            </n-button>
          </template>
          {{ t('maa.control.tooltip.edit-task-config') }}
        </Tooltip>
      </n-flex>
    </template>

    <n-flex vertical>
      <n-flex align="center" :wrap="false">
        <n-select
          :options="taskConfigOptions"
          :value="activeTaskConfig"
          size="small"
          @update:value="switchTaskConfig"
        ></n-select>
        <n-tag size="small" :bordered="false">
          {{ t('maa.control.task.count', String(tasks.length)) }}
        </n-tag>
      </n-flex>

      <div v-if="tasks.length > 0" class="task-list">
        <task-summary-row
          v-for="task in tasks"
          :key="task.__key"
          :task="task"
          :show-summary="showSummary"
        ></task-summary-row>
      </div>
      <div v-else class="task-empty">
        <span>{{ t('maa.control.task.empty') }}</span>
        <n-button text @click="openTaskConfig">{{ t('maa.control.task.go-config') }}</n-button>
      </div>

      <n-flex justify="space-between" align="center">
        <n-button size="small" text @click="showSummary = !showSummary">
          {{ showSummary ? t('maa.control.task.only-titles') : t('maa.control.task.show-summary') }}
        </n-button>
        <n-popselect
          :options="presetOptions"
          size="small"
          scrollable
          :disabled="presets.length === 0"
          @update:value="applyPreset"
        >
          <n-button size="small" :disabled="presets.length === 0">
            {{ t('maa.control.task.use-preset') }}
          </n-button>
        </n-popselect>
      </n-flex>
    </n-flex>
  </n-card>
</template>

<style scoped>
.task-list {
  max-height: 260px;
  overflow-y: auto;
  border: 1px solid var(--vscode-editorWidget-border);
}

.task-empty {
  display: flex;
  align-items: center;
  gap: 8px;
  opacity: 0.8;
}
</style>
