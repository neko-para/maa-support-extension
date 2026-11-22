<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'

import type { TaskConfigSummary } from '@nekosu/maa-types'

import { t } from '../../utils/locale'

const props = defineProps<{
  config: TaskConfigSummary
  active: boolean
  editing: boolean
  dropBefore: boolean
  dropAfter: boolean
  draggable: boolean
  closable: boolean
}>()

const emit = defineEmits<{
  select: []
  renameStart: []
  renameSubmit: [name: string]
  renameCancel: []
  contextmenu: [event: MouseEvent]
  close: []
  dragstart: [event: DragEvent]
  dragend: []
  dragover: [before: boolean, event: DragEvent]
  drop: [before: boolean, event: DragEvent]
}>()

const editInput = ref<HTMLInputElement | null>(null)
const draft = ref('')
let submitted = false

watch(
  () => props.editing,
  async editing => {
    if (!editing) {
      return
    }
    draft.value = props.config.name
    submitted = false
    await nextTick()
    editInput.value?.focus()
    editInput.value?.select()
  },
  { immediate: true }
)

function onClick() {
  if (!props.editing) {
    emit('select')
  }
}

function onDblClick() {
  if (!props.editing) {
    emit('renameStart')
  }
}

function commitRename() {
  if (submitted) {
    return
  }
  submitted = true
  const name = draft.value.trim()
  if (name) {
    emit('renameSubmit', name)
  } else {
    emit('renameCancel')
  }
}

function cancelRename() {
  if (submitted) {
    return
  }
  submitted = true
  emit('renameCancel')
}

function onBlur() {
  if (props.editing) {
    commitRename()
  }
}

function onDragStart(event: DragEvent) {
  if (!props.draggable || props.editing) {
    event.preventDefault()
    return
  }
  emit('dragstart', event)
}

function onDragOver(event: DragEvent) {
  if (!props.draggable || props.editing) {
    return
  }
  event.preventDefault()
  const rect = (event.currentTarget as HTMLElement).getBoundingClientRect()
  emit('dragover', event.clientX < rect.left + rect.width / 2, event)
}

function onDrop(event: DragEvent) {
  if (!props.draggable || props.editing) {
    return
  }
  event.preventDefault()
  const rect = (event.currentTarget as HTMLElement).getBoundingClientRect()
  emit('drop', event.clientX < rect.left + rect.width / 2, event)
}
</script>

<template>
  <div
    class="config-tab"
    :class="{
      'is-active': active,
      'drop-before': dropBefore,
      'drop-after': dropAfter
    }"
    :draggable="draggable && !editing"
    @click="onClick"
    @dblclick="onDblClick"
    @contextmenu.prevent.stop="emit('contextmenu', $event)"
    @dragstart="onDragStart"
    @dragend="emit('dragend')"
    @dragover="onDragOver"
    @drop="onDrop"
  >
    <template v-if="editing">
      <input
        ref="editInput"
        v-model="draft"
        class="config-tab-input"
        :placeholder="t('maa.task.config.rename-placeholder')"
        @click.stop
        @dblclick.stop
        @keydown.enter.prevent.stop="commitRename"
        @keydown.esc.prevent.stop="cancelRename"
        @blur="onBlur"
      />
    </template>
    <template v-else>
      <span class="config-tab-name">{{ config.name }}</span>
      <span class="config-tab-count">{{ config.count }}</span>
      <button v-if="closable" class="config-tab-close" @click.stop="emit('close')" @dblclick.stop>
        ✕
      </button>
    </template>
  </div>
</template>

<style scoped>
.config-tab {
  position: relative;
  display: flex;
  align-items: center;
  gap: 6px;
  flex: 0 0 auto;
  height: 26px;
  padding: 0 10px;
  box-sizing: border-box;
  border: 1px solid transparent;
  border-bottom: none;
  color: var(--vscode-foreground, inherit);
  font-size: 12px;
  white-space: nowrap;
  cursor: pointer;
  user-select: none;
}

.config-tab:hover {
  background: var(--vscode-toolbar-hoverBackground, rgba(128, 128, 128, 0.18));
}

.config-tab.flash {
  animation: config-tab-flash 1.2s ease-out;
}

@keyframes config-tab-flash {
  0% {
    background: var(--vscode-editor-findMatchHighlightBackground, rgba(234, 92, 0, 0.33));
  }
  100% {
    background: transparent;
  }
}

.config-tab.is-active {
  border-color: var(--vscode-editorWidget-border, var(--vscode-panel-border, transparent));
  background: var(--vscode-tab-activeBackground, transparent);
  color: var(--vscode-tab-activeForeground, var(--vscode-foreground, inherit));
}

.config-tab.drop-before::before,
.config-tab.drop-after::after {
  content: '';
  position: absolute;
  top: 0;
  bottom: 0;
  width: 2px;
  background: var(--vscode-focusBorder, #007fd4);
  pointer-events: none;
}

.config-tab.drop-before::before {
  left: -1px;
}

.config-tab.drop-after::after {
  right: -1px;
}

.config-tab-close {
  appearance: none;
  border: 0;
  background: transparent;
  color: var(--vscode-descriptionForeground, inherit);
  width: 14px;
  height: 14px;
  padding: 0;
  cursor: pointer;
  font-size: 10px;
  line-height: 1;
}

.config-tab-close:hover {
  color: var(--vscode-errorForeground, #f14c4c);
}

.config-tab-name {
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 180px;
}

.config-tab-count {
  min-width: 16px;
  padding: 0 4px;
  border-radius: 8px;
  background: var(--vscode-badge-background, rgba(128, 128, 128, 0.35));
  color: var(--vscode-badge-foreground, inherit);
  font-size: 10px;
  line-height: 16px;
  text-align: center;
}

.config-tab-input {
  width: 140px;
  height: 20px;
  padding: 0 4px;
  border: 1px solid var(--vscode-focusBorder, #007fd4);
  background: var(--vscode-input-background, transparent);
  color: var(--vscode-input-foreground, inherit);
  font-family: var(--vscode-font-family, inherit);
  font-size: 12px;
  outline: none;
}
</style>
