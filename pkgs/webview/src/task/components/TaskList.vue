<script setup lang="ts">
import { NButton, NCard, useDialog, useMessage } from 'naive-ui'
import { computed, nextTick, ref, watch } from 'vue'

import type { TaskConfig } from '@nekosu/maa-pipeline-manager/logic'
import type { TaskActionResult } from '@nekosu/maa-types'

import TaskIcon from '../../components/task/TaskIcon.vue'
import { useLabelMap } from '../../components/task/useCaseLabels'
import { t } from '../../utils/locale'
import { moveKey } from '../../utils/task'
import { ipc } from '../ipc'
import { expandedKeys, hostState, interfaceJson, toggleExpanded } from '../state'
import TaskCard from './TaskCard.vue'

const props = defineProps<{
  tasks: TaskConfig[]
}>()

const emit = defineEmits<{
  openAdd: []
}>()

const message = useMessage()
const dialog = useDialog()

const draggingKey = ref('')
const dropKey = ref('')
const dropBefore = ref(true)

const presets = computed(() => {
  return interfaceJson.value.preset ?? []
})

const presetLabels = useLabelMap(() =>
  presets.value.map(info => ({ id: info.name, label: info.label }))
)

function isExpanded(task: TaskConfig) {
  return !!task.__key && expandedKeys.value.has(task.__key)
}

function toggleTask(task: TaskConfig) {
  toggleExpanded(task.__key)
}

async function runTask(task: TaskConfig) {
  if (!task.__key) {
    return
  }
  const result = (await ipc.call({
    command: 'runTask',
    key: task.__key
  })) as TaskActionResult
  if (!result.ok) {
    message.error(result.error)
  }
}

async function removeTask(task: TaskConfig) {
  if (!task.__key) {
    return
  }
  const result = (await ipc.call({
    command: 'removeTask',
    key: task.__key
  })) as TaskActionResult
  if (!result.ok) {
    message.error(result.error)
  }
}

function applyPreset(preset: string) {
  dialog.warning({
    title: t('maa.task.config.confirm-preset-title'),
    content: t('maa.task.config.confirm-preset', preset),
    positiveText: t('maa.task.config.confirm'),
    negativeText: t('maa.task.config.cancel'),
    onPositiveClick: async () => {
      const result = (await ipc.call({
        command: 'usePreset',
        preset
      })) as TaskActionResult
      if (!result.ok) {
        message.error(result.error)
      }
    }
  })
}

function onDragStart(task: TaskConfig, event: DragEvent) {
  if (!task.__key) {
    event.preventDefault()
    return
  }
  draggingKey.value = task.__key
  dropKey.value = ''
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('text/plain', task.__key)
  }
}

function onDragOver(event: DragEvent, task: TaskConfig) {
  if (!draggingKey.value || !task.__key) {
    return
  }
  event.preventDefault()
  if (event.dataTransfer) {
    event.dataTransfer.dropEffect = 'move'
  }
  const rect = (event.currentTarget as HTMLElement).getBoundingClientRect()
  dropKey.value = task.__key
  dropBefore.value = event.clientY < rect.top + rect.height / 2
}

async function onDrop(event: DragEvent, task: TaskConfig) {
  event.preventDefault()
  const fromKey = draggingKey.value
  const toKey = task.__key
  if (!fromKey || !toKey || fromKey === toKey) {
    clearDrag()
    return
  }
  const keys = props.tasks.map(info => info.__key).filter((key): key is string => !!key)
  const from = keys.indexOf(fromKey)
  const to = keys.indexOf(toKey)
  const next = moveKey(keys, from, to, dropBefore.value)
  clearDrag()
  if (next.every((key, index) => key === keys[index])) {
    return
  }
  const result = (await ipc.call({ command: 'reorderTasks', keys: next })) as TaskActionResult
  if (!result.ok) {
    message.error(result.error)
  }
}

function clearDrag() {
  draggingKey.value = ''
  dropKey.value = ''
}

const knownKeys = new Set<string>()
let initialized = false
let skipHighlight = false
let currentConfig = hostState.value.activeTaskConfig ?? ''

watch(
  () => hostState.value.activeTaskConfig,
  id => {
    if (id && id !== currentConfig) {
      currentConfig = id
      skipHighlight = true
    }
  }
)

watch(
  () =>
    (hostState.value.interfaceConfigJson?.task ?? [])
      .map(task => task.__key ?? '')
      .filter(key => !!key),
  keys => {
    if (!initialized || skipHighlight) {
      initialized = true
      skipHighlight = false
      knownKeys.clear()
      for (const key of keys) {
        knownKeys.add(key)
      }
      return
    }
    const added = keys.filter(key => !knownKeys.has(key))
    knownKeys.clear()
    for (const key of keys) {
      knownKeys.add(key)
    }
    if (added.length === 0) {
      return
    }
    nextTick(() => {
      for (const key of added) {
        const el = document.querySelector<HTMLElement>(`[data-task-key="${key}"]`)
        if (!el) {
          continue
        }
        el.scrollIntoView({ block: 'nearest' })
        const card = el.querySelector<HTMLElement>('.task-card') ?? el
        card.classList.add('flash')
        setTimeout(() => card.classList.remove('flash'), 1200)
      }
    })
  }
)
</script>

<template>
  <div class="task-list-root">
    <div v-if="tasks.length === 0" class="task-empty">
      <n-card size="small" class="task-empty-card">
        <div class="task-empty-title">{{ t('maa.task.config.empty') }}</div>
        <div class="task-empty-hint">{{ t('maa.task.config.empty-hint') }}</div>
        <div>
          <n-button size="small" type="primary" @click="emit('openAdd')">
            {{ t('maa.task.config.add-task') }}
          </n-button>
        </div>
        <div v-if="presets.length > 0" class="task-preset-list">
          <div
            v-for="preset in presets"
            :key="preset.name"
            class="task-preset-card"
            @click="applyPreset(preset.name)"
          >
            <task-icon v-if="preset.icon" :icon="preset.icon" size="small"></task-icon>
            <span class="task-preset-name">{{ presetLabels[preset.name] || preset.name }}</span>
            <span class="task-preset-count">{{ preset.task?.length ?? 0 }}</span>
          </div>
        </div>
      </n-card>
    </div>

    <div v-else class="task-cards">
      <div
        v-for="task in tasks"
        :key="task.__key ?? task.name"
        class="task-row"
        :class="{
          'drop-before': dropKey === task.__key && dropBefore,
          'drop-after': dropKey === task.__key && !dropBefore
        }"
        :data-task-key="task.__key"
        @dragover="onDragOver($event, task)"
        @drop="onDrop($event, task)"
      >
        <task-card
          :task="task"
          :expanded="isExpanded(task)"
          :dragging="draggingKey === task.__key"
          @toggle="toggleTask(task)"
          @remove="removeTask(task)"
          @run="runTask(task)"
          @dragstart="onDragStart(task, $event)"
          @dragend="clearDrag"
        />
      </div>
    </div>
  </div>
</template>

<style scoped>
.task-list-root {
  flex: 1;
  min-height: 0;
  overflow-x: hidden;
  overflow-y: auto;
  padding: 2px;
  box-sizing: border-box;
}

.task-cards {
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-width: 1100px;
  margin: 0 auto;
}

.task-row {
  position: relative;
}

.task-row.drop-before::before,
.task-row.drop-after::after {
  content: '';
  position: absolute;
  left: 0;
  right: 0;
  height: 2px;
  background: var(--vscode-focusBorder, #007fd4);
  pointer-events: none;
  z-index: 2;
}

.task-row.drop-before::before {
  top: -4px;
}

.task-row.drop-after::after {
  bottom: -4px;
}

.task-row.flash {
  animation: task-flash 1.2s ease-out;
}

@keyframes task-flash {
  0% {
    background: var(--vscode-editor-findMatchHighlightBackground, rgba(234, 92, 0, 0.33));
  }
  100% {
    background: transparent;
  }
}

.task-empty {
  display: flex;
  justify-content: center;
  padding: 32px 16px;
}

.task-empty-card {
  width: min(560px, 100%);
}

.task-empty-title {
  font-size: 15px;
  font-weight: 500;
  margin-bottom: 6px;
}

.task-empty-hint {
  color: var(--vscode-descriptionForeground, inherit);
  font-size: 12px;
  margin-bottom: 12px;
}

.task-preset-list {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 16px;
}

.task-preset-card {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  border: 1px solid var(--vscode-editorWidget-border, var(--vscode-panel-border, transparent));
  cursor: pointer;
  min-width: 120px;
}

.task-preset-card:hover {
  background: var(--vscode-toolbar-hoverBackground, rgba(128, 128, 128, 0.18));
}

.task-preset-name {
  font-size: 12px;
}

.task-preset-count {
  color: var(--vscode-badge-foreground, inherit);
  background: var(--vscode-badge-background, rgba(128, 128, 128, 0.35));
  border-radius: 8px;
  padding: 0 5px;
  font-size: 10px;
  line-height: 16px;
}
</style>
