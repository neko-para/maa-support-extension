<script setup lang="ts">
import PlayArrowOutlined from '@vicons/material/es/PlayArrowOutlined'
import { NButton, NDropdown, NIcon, NTag } from 'naive-ui'
import type { DropdownMixedOption } from 'naive-ui/es/dropdown/src/interface'
import { computed, reactive } from 'vue'

import type { TaskConfig } from '@nekosu/maa-pipeline-manager/logic'

import Tooltip from '../../components/AppTooltip.vue'
import TaskDescriptionPopover from '../../components/task/TaskDescriptionPopover.vue'
import TaskIcon from '../../components/task/TaskIcon.vue'
import TaskOptions from '../../components/task/TaskOptions.vue'
import { useTaskContext } from '../../components/task/context'
import { useTranslatedText } from '../../components/task/useTranslatedText'
import { t } from '../../utils/locale'
import { buildTaskOptions, findTaskMeta, isTaskCompatible } from '../../utils/task'
import { hostState } from '../state'
import OptionPreviewTags from './OptionPreviewTags.vue'

const props = withDefaults(
  defineProps<{
    task: TaskConfig
    expanded: boolean
    dragging?: boolean
  }>(),
  { dragging: false }
)

const emit = defineEmits<{
  toggle: []
  remove: []
  run: []
  dragstart: [event: DragEvent]
  dragend: []
}>()

const { ctrlRtBase, interfaceJson, resRt, send } = useTaskContext()

const taskMeta = computed(() => {
  return findTaskMeta(interfaceJson.value, props.task.name)
})

const compatible = computed(() => {
  return isTaskCompatible(interfaceJson.value, hostState.value.interfaceConfigJson, props.task)
})

const taskLabel = useTranslatedText(() => taskMeta.value?.label)
const displayName = computed(() => taskLabel.value || props.task.name)
const hasOptions = computed(() => {
  return (
    buildTaskOptions(props.task, interfaceJson.value, ctrlRtBase.value, resRt.value.rt).length > 0
  )
})

const menu = reactive({
  show: false,
  x: 0,
  y: 0
})

const menuOptions = computed<DropdownMixedOption[]>(() => [
  {
    label: t('maa.task.config.run-task'),
    key: 'run',
    disabled: !compatible.value
  }
])

function openMenu(event: MouseEvent) {
  menu.x = event.clientX
  menu.y = event.clientY
  menu.show = true
}

function onMenuSelect(key: string | number) {
  menu.show = false
  if (key === 'run' && compatible.value) {
    emit('run')
  }
}

function runTask() {
  if (compatible.value) {
    emit('run')
  }
}

function revealTask() {
  send({
    command: 'revealInterface',
    dest: {
      type: 'task',
      task: props.task.name
    }
  })
}

function revealEntry() {
  if (!taskMeta.value) {
    return
  }
  send({
    command: 'revealInterface',
    dest: {
      type: 'entry',
      entry: taskMeta.value.entry,
      task: props.task.name
    }
  })
}

function onDragStart(event: DragEvent) {
  emit('dragstart', event)
}
</script>

<template>
  <div
    class="task-card"
    :class="{ 'is-expanded': expanded, 'is-dragging': dragging }"
    @contextmenu.prevent="openMenu"
  >
    <div class="task-card-header">
      <span
        class="task-drag-handle"
        draggable="true"
        @mousedown.stop
        @dragstart="onDragStart"
        @dragend="emit('dragend')"
      >
        ⠿
      </span>

      <button v-if="hasOptions" class="task-collapse" @click="emit('toggle')">
        {{ expanded ? '▾' : '▸' }}
      </button>
      <span v-else class="task-collapse-placeholder"></span>

      <task-icon v-if="taskMeta?.icon" :icon="taskMeta.icon" size="medium"></task-icon>

      <div class="task-title-block">
        <div class="task-title-line">
          <n-button text class="task-name" :title="task.name" @click="revealTask">
            {{ displayName }}
          </n-button>
          <task-description-popover
            v-if="taskMeta?.description"
            :text="taskMeta.description"
            :title="displayName"
          ></task-description-popover>
          <n-button v-if="taskMeta?.entry" text class="task-entry" @click="revealEntry">
            {{ taskMeta.entry }}
          </n-button>
        </div>
      </div>

      <div class="task-spacer"></div>

      <tooltip v-if="!compatible" trigger="hover">
        <template #trigger>
          <span class="task-compat-badge">
            <n-tag size="small" type="warning" :bordered="false">⚠</n-tag>
          </span>
        </template>
        {{ t('maa.task.config.incompatible') }}
      </tooltip>

      <n-button
        text
        class="task-run"
        :disabled="!compatible"
        :title="compatible ? t('maa.task.config.run-task') : t('maa.task.config.incompatible')"
        @click="runTask"
      >
        <n-icon><play-arrow-outlined /></n-icon>
      </n-button>
      <n-button text class="task-remove" @click="emit('remove')">✕</n-button>
    </div>

    <n-dropdown
      trigger="manual"
      :show="menu.show"
      :x="menu.x"
      :y="menu.y"
      :options="menuOptions"
      placement="bottom-start"
      @select="onMenuSelect"
      @clickoutside="menu.show = false"
    />

    <div v-if="hasOptions && expanded" class="task-card-options">
      <task-options :task="task"></task-options>
    </div>
    <div v-else-if="hasOptions" class="task-card-preview">
      <option-preview-tags :task="task"></option-preview-tags>
    </div>
  </div>
</template>

<style scoped>
.task-card {
  min-width: 0;
  border: 1px solid var(--vscode-editorWidget-border, var(--vscode-panel-border, transparent));
  background: var(--vscode-editorWidget-background, transparent);
}

.task-card.flash {
  animation: task-card-flash 1.2s ease-out;
}

@keyframes task-card-flash {
  0% {
    background: var(--vscode-editor-findMatchHighlightBackground, rgba(234, 92, 0, 0.33));
  }
  100% {
    background: var(--vscode-editorWidget-background, transparent);
  }
}

.task-card.is-dragging {
  opacity: 0.5;
}

.task-card-header {
  display: flex;
  align-items: center;
  gap: 6px;
  min-height: 30px;
  padding: 2px 8px;
  box-sizing: border-box;
}

.task-drag-handle {
  cursor: grab;
  color: var(--vscode-descriptionForeground, gray);
  font-size: 13px;
  line-height: 1;
  user-select: none;
}

.task-drag-handle:active {
  cursor: grabbing;
}

.task-drag-handle.is-disabled {
  cursor: not-allowed;
  opacity: 0.5;
}

.task-collapse,
.task-collapse-placeholder {
  width: 18px;
  height: 18px;
  flex: 0 0 18px;
}

.task-collapse {
  appearance: none;
  border: 0;
  background: transparent;
  color: var(--vscode-foreground, inherit);
  width: 18px;
  height: 18px;
  padding: 0;
  cursor: pointer;
  font-size: 11px;
  line-height: 1;
}

.task-title-block {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.task-title-line {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.task-name {
  font-size: 13px;
  font-weight: 500;
}

.task-entry {
  color: var(--vscode-descriptionForeground, gray);
  font-family: var(--vscode-editor-font-family, monospace);
  font-size: 11px;
}

.task-spacer {
  flex: 1;
}

.task-compat-badge {
  display: inline-flex;
}

.task-run {
  color: var(--vscode-descriptionForeground, gray);
  font-size: 13px;
  opacity: 0;
}

.task-card:hover .task-run,
.task-run:focus-visible {
  opacity: 1;
}

.task-run:hover {
  color: var(--vscode-textLink-foreground, #3794ff);
}

.task-remove {
  color: var(--vscode-descriptionForeground, gray);
  font-size: 12px;
}

.task-remove:hover {
  color: var(--vscode-errorForeground, #f14c4c);
}

.task-card-options {
  padding: 4px 10px 10px 34px;
  border-top: 1px solid var(--vscode-editorWidget-border, transparent);
}

.task-card-preview {
  min-width: 0;
  padding: 0 10px 6px 34px;
  overflow: hidden;
}
</style>
