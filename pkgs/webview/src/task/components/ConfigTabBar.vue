<script setup lang="ts">
import { NDropdown, useDialog, useMessage } from 'naive-ui'
import type { DropdownMixedOption } from 'naive-ui/es/dropdown/src/interface'
import { computed, nextTick, reactive, ref, watch } from 'vue'

import type { TaskActionResult } from '@nekosu/maa-types'

import { t } from '../../utils/locale'
import { moveKey } from '../../utils/task'
import { ipc } from '../ipc'
import { activeTaskConfig, taskConfigs } from '../state'
import ConfigTab from './ConfigTab.vue'

const message = useMessage()
const dialog = useDialog()

const createPending = ref(false)

const editingId = ref('')

const menu = reactive<{
  show: boolean
  x: number
  y: number
  id: string
}>({
  show: false,
  x: 0,
  y: 0,
  id: ''
})

const draggingId = ref('')
const dropTargetId = ref('')
const dropBefore = ref(true)

watch(activeTaskConfig, async id => {
  if (!id) {
    return
  }
  await nextTick()
  const el = document.querySelector<HTMLElement>(`[data-config-id="${id}"]`)
  if (!el) {
    return
  }
  el.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  el.classList.add('flash')
  setTimeout(() => el.classList.remove('flash'), 1200)
})

const menuOptions = computed<DropdownMixedOption[]>(() => {
  const index = taskConfigs.value.findIndex(info => info.id === menu.id)
  const last = taskConfigs.value.length - 1
  return [
    { label: t('maa.task.config.rename'), key: 'rename' },
    { label: t('maa.task.config.duplicate'), key: 'duplicate' },
    {
      label: t('maa.task.config.delete'),
      key: 'delete',
      disabled: taskConfigs.value.length <= 1
    },
    { type: 'divider', key: 'divider' },
    { label: t('maa.task.config.move-left'), key: 'move-left', disabled: index <= 0 },
    {
      label: t('maa.task.config.move-right'),
      key: 'move-right',
      disabled: index < 0 || index >= last
    },
    { label: t('maa.task.config.move-first'), key: 'move-first', disabled: index <= 0 },
    {
      label: t('maa.task.config.move-last'),
      key: 'move-last',
      disabled: index < 0 || index >= last
    }
  ]
})

const overflowOptions = computed<DropdownMixedOption[]>(() => {
  return taskConfigs.value.map(info => {
    return {
      key: info.id,
      label: info.id === activeTaskConfig.value ? `✓ ${info.name}` : info.name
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

async function switchTo(id: string) {
  if (!id || id === activeTaskConfig.value) {
    return
  }
  await runAction({ command: 'switchConfig', id })
}

function nextConfigName() {
  const names = new Set(taskConfigs.value.map(info => info.name))
  let index = taskConfigs.value.length + 1
  while (names.has(t('maa.task.config.default-name', String(index)))) {
    index += 1
  }
  return t('maa.task.config.default-name', String(index))
}

async function createConfig() {
  if (createPending.value) {
    return
  }
  createPending.value = true
  await runAction({ command: 'createConfig', name: nextConfigName() })
  createPending.value = false
}

function startRename(id: string) {
  editingId.value = id
}

async function submitRename(id: string, name: string) {
  if (editingId.value !== id) {
    return
  }
  editingId.value = ''
  const target = taskConfigs.value.find(info => info.id === id)
  const trimmed = name.trim()
  if (!target || !trimmed || trimmed === target.name) {
    return
  }
  await runAction({ command: 'renameConfig', id, name: trimmed })
}

function cancelRename() {
  editingId.value = ''
}

function onContextMenu(id: string, event: MouseEvent) {
  menu.id = id
  menu.x = event.clientX
  menu.y = event.clientY
  menu.show = true
}

async function duplicateConfig(id: string) {
  await runAction({ command: 'duplicateConfig', id })
}

function deleteConfig(id: string) {
  if (taskConfigs.value.length <= 1) {
    return
  }
  const target = taskConfigs.value.find(info => info.id === id)
  if (!target) {
    return
  }
  dialog.warning({
    title: t('maa.task.config.confirm-delete-title'),
    content: t('maa.task.config.confirm-delete', target.name),
    positiveText: t('maa.task.config.confirm'),
    negativeText: t('maa.task.config.cancel'),
    onPositiveClick: async () => {
      await runAction({ command: 'deleteConfig', id })
    }
  })
}

async function reorder(ids: string[]) {
  if (ids.length !== taskConfigs.value.length) {
    return
  }
  await runAction({ command: 'reorderConfigs', ids })
}

async function moveConfig(id: string, delta: -1 | 1) {
  const ids = taskConfigs.value.map(info => info.id)
  const from = ids.indexOf(id)
  const to = from + delta
  if (from < 0 || to < 0 || to >= ids.length) {
    return
  }
  const next = [...ids]
  const [moved] = next.splice(from, 1)
  next.splice(to, 0, moved!)
  await reorder(next)
}

async function moveFirst(id: string) {
  const ids = taskConfigs.value.map(info => info.id)
  if (!ids.includes(id) || ids[0] === id) {
    return
  }
  await reorder([id, ...ids.filter(value => value !== id)])
}

async function moveLast(id: string) {
  const ids = taskConfigs.value.map(info => info.id)
  if (!ids.includes(id) || ids[ids.length - 1] === id) {
    return
  }
  await reorder([...ids.filter(value => value !== id), id])
}

function onMenuSelect(key: string | number) {
  const id = menu.id
  menu.show = false
  if (!id) {
    return
  }
  switch (key) {
    case 'rename':
      startRename(id)
      break
    case 'duplicate':
      void duplicateConfig(id)
      break
    case 'delete':
      deleteConfig(id)
      break
    case 'move-left':
      void moveConfig(id, -1)
      break
    case 'move-right':
      void moveConfig(id, 1)
      break
    case 'move-first':
      void moveFirst(id)
      break
    case 'move-last':
      void moveLast(id)
      break
  }
}

function onOverflowSelect(key: string | number) {
  void switchTo(String(key))
}

function onTabDragStart(id: string, event: DragEvent) {
  draggingId.value = id
  dropTargetId.value = ''
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('text/plain', id)
  }
}

function onTabDragOver(id: string, before: boolean) {
  if (!draggingId.value || draggingId.value === id) {
    dropTargetId.value = ''
    return
  }
  dropTargetId.value = id
  dropBefore.value = before
}

async function onTabDrop(id: string, before: boolean) {
  const from = taskConfigs.value.findIndex(info => info.id === draggingId.value)
  const to = taskConfigs.value.findIndex(info => info.id === id)
  clearDrag()
  if (from < 0 || to < 0) {
    return
  }
  const ids = taskConfigs.value.map(info => info.id)
  const next = moveKey(ids, from, to, before)
  if (next.every((value, index) => value === ids[index])) {
    return
  }
  await reorder(next)
}

function clearDrag() {
  draggingId.value = ''
  dropTargetId.value = ''
}
</script>

<template>
  <div class="config-tab-bar">
    <div class="config-tabs-scroll">
      <config-tab
        v-for="config in taskConfigs"
        :data-config-id="config.id"
        :key="config.id"
        :config="config"
        :active="config.id === activeTaskConfig"
        :editing="editingId === config.id"
        :drop-before="dropTargetId === config.id && dropBefore"
        :drop-after="dropTargetId === config.id && !dropBefore"
        :draggable="true"
        :closable="taskConfigs.length > 1"
        @select="switchTo(config.id)"
        @contextmenu="onContextMenu(config.id, $event)"
        @close="deleteConfig(config.id)"
        @rename-start="startRename(config.id)"
        @rename-submit="name => submitRename(config.id, name)"
        @rename-cancel="cancelRename"
        @dragstart="onTabDragStart(config.id, $event)"
        @dragend="clearDrag"
        @dragover="before => onTabDragOver(config.id, before)"
        @drop="before => onTabDrop(config.id, before)"
      ></config-tab>

      <button
        class="config-tab-add"
        :title="t('maa.task.config.new')"
        :disabled="createPending"
        @click="createConfig"
      >
        +
      </button>
    </div>

    <div class="config-tab-actions">
      <n-dropdown trigger="click" :options="overflowOptions" @select="onOverflowSelect">
        <button class="config-tab-more" :title="t('maa.task.config.overflow')">⋯</button>
      </n-dropdown>
      <n-dropdown
        trigger="manual"
        :show="menu.show"
        :x="menu.x"
        :y="menu.y"
        :options="menuOptions"
        @select="onMenuSelect"
        @clickoutside="menu.show = false"
      />
    </div>
  </div>
</template>

<style scoped>
.config-tab-bar {
  display: flex;
  align-items: flex-end;
  gap: 4px;
  min-height: 28px;
  border-bottom: 1px solid
    var(--vscode-editorWidget-border, var(--vscode-panel-border, transparent));
}

.config-tabs-scroll {
  display: flex;
  align-items: flex-end;
  gap: 2px;
  flex: 1;
  min-width: 0;
  overflow-x: auto;
  overflow-y: hidden;
  scrollbar-width: thin;
}

.config-tab-actions {
  display: flex;
  align-items: center;
  flex: 0 0 auto;
  padding-bottom: 2px;
}

.config-tab-add,
.config-tab-more {
  appearance: none;
  border: 0;
  background: transparent;
  color: var(--vscode-foreground, inherit);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border-radius: 4px;
  cursor: pointer;
  font-size: 14px;
  line-height: 1;
}

.config-tab-add:hover,
.config-tab-more:hover {
  background: var(--vscode-toolbar-hoverBackground, rgba(128, 128, 128, 0.18));
}
</style>
