<script setup lang="ts">
import DoneAllOutlined from '@vicons/material/es/DoneAllOutlined'
import SearchOutlined from '@vicons/material/es/SearchOutlined'
import {
  NButton,
  NCheckbox,
  NFlex,
  NIcon,
  NInput,
  NModal,
  NTag,
  useDialog,
  useMessage
} from 'naive-ui'
import { computed, ref, watch } from 'vue'

import type { Task } from '@nekosu/maa-pipeline-manager/logic'
import type { TaskActionResult } from '@nekosu/maa-types'

import Tooltip from '../../components/AppTooltip.vue'
import TaskDescriptionPopover from '../../components/task/TaskDescriptionPopover.vue'
import TaskIcon from '../../components/task/TaskIcon.vue'
import { useLabelMap } from '../../components/task/useCaseLabels'
import { t } from '../../utils/locale'
import { ipc } from '../ipc'
import { allTasks, hostState, interfaceJson } from '../state'

const props = defineProps<{
  show: boolean
}>()

const emit = defineEmits<{
  'update:show': [value: boolean]
}>()

const message = useMessage()
const dialog = useDialog()

const searchOpen = ref(false)
const search = ref('')
const selected = ref<string[]>([])
const translations = ref<Record<string, string>>({})
const loading = ref(false)

const addedNames = computed(() => {
  return new Set((hostState.value.interfaceConfigJson?.task ?? []).map(task => task.name))
})

function translationKey(task: Task, field: 'label' | 'description') {
  return `${task.name}\u0000${field}\u0000${task[field] ?? ''}`
}

function translatedText(task: Task, field: 'label' | 'description') {
  return translations.value[translationKey(task, field)] ?? task[field] ?? ''
}

const labelMap = computed<Record<string, string>>(() => {
  const result: Record<string, string> = {}
  for (const task of allTasks.value) {
    result[task.name] = translatedText(task, 'label') || task.name
  }
  return result
})

const groupLabels = useLabelMap(() =>
  (interfaceJson.value.group ?? []).map(group => ({ id: group.name, label: group.label }))
)

/** 按 PI 的 task.group 归组；没有分组或分组未声明的任务落在「未分组」 */
const groups = computed(() => {
  const declared = interfaceJson.value.group ?? []
  const byId = new Map(declared.map(group => [group.name, group]))
  const buckets = new Map<string, Task[]>()
  const ungrouped: Task[] = []
  for (const task of filtered.value) {
    const groupId = task.group?.[0]
    if (groupId && byId.has(groupId)) {
      const list = buckets.get(groupId) ?? []
      list.push(task)
      buckets.set(groupId, list)
    } else {
      ungrouped.push(task)
    }
  }
  const result: { id: string; title: string; tasks: Task[] }[] = []
  for (const group of declared) {
    const tasks = buckets.get(group.name)
    if (tasks && tasks.length > 0) {
      result.push({
        id: group.name,
        title: groupLabels.value[group.name] || group.name,
        tasks
      })
    }
  }
  if (ungrouped.length > 0) {
    result.push({ id: '', title: t('maa.task.config.group-ungrouped'), tasks: ungrouped })
  }
  return result
})

const filtered = computed(() => {
  const keyword = search.value.trim().toLowerCase()
  if (!keyword) {
    return allTasks.value
  }
  return allTasks.value.filter(task => {
    return (
      task.name.toLowerCase().includes(keyword) ||
      (task.label ?? '').toLowerCase().includes(keyword) ||
      (task.description ?? '').toLowerCase().includes(keyword) ||
      translatedText(task, 'label').toLowerCase().includes(keyword) ||
      translatedText(task, 'description').toLowerCase().includes(keyword)
    )
  })
})

async function loadTranslations() {
  const pending: { key: string; text: string }[] = []
  for (const task of allTasks.value) {
    if (task.label) {
      pending.push({ key: translationKey(task, 'label'), text: task.label })
    }
    if (task.description) {
      pending.push({ key: translationKey(task, 'description'), text: task.description })
    }
  }
  const missing = pending.filter(item => !(item.key in translations.value))
  if (missing.length === 0) {
    return
  }
  loading.value = true
  await Promise.allSettled(
    missing.map(async item => {
      try {
        const value = (await ipc.call({ command: 'translate', key: item.text })) as string
        translations.value = {
          ...translations.value,
          [item.key]: value || item.text
        }
      } catch {
        translations.value = {
          ...translations.value,
          [item.key]: item.text
        }
      }
    })
  )
  loading.value = false
}

watch(
  () => props.show,
  show => {
    if (show) {
      searchOpen.value = false
      search.value = ''
      selected.value = []
      void loadTranslations()
    }
  },
  { immediate: true }
)

function toggleTask(name: string, checked: boolean) {
  if (checked) {
    if (!selected.value.includes(name)) {
      selected.value = [...selected.value, name]
    }
  } else {
    selected.value = selected.value.filter(value => value !== name)
  }
}

function close() {
  emit('update:show', false)
}

function addAll() {
  const pending = allTasks.value
    .filter(task => !addedNames.value.has(task.name))
    .map(task => task.name)
  if (pending.length === 0) {
    return
  }
  dialog.warning({
    title: t('maa.task.config.confirm-add-all-title'),
    content: t('maa.task.config.confirm-add-all'),
    positiveText: t('maa.task.config.confirm'),
    negativeText: t('maa.task.config.cancel'),
    onPositiveClick: async () => {
      const result = (await ipc.call({
        command: 'addTasks',
        tasks: pending
      })) as TaskActionResult
      if (!result.ok) {
        message.error(result.error)
        return
      }
      selected.value = []
      search.value = ''
      close()
    }
  })
}

async function addSelected() {
  if (selected.value.length === 0) {
    return
  }
  const result = (await ipc.call({
    command: 'addTasks',
    tasks: [...selected.value]
  })) as TaskActionResult
  if (!result.ok) {
    message.error(result.error)
    return
  }
  selected.value = []
  search.value = ''
  close()
}
</script>

<template>
  <n-modal
    preset="card"
    :show="show"
    :title="t('maa.task.config.add-dialog-title')"
    style="width: 70vw; max-width: 720px"
    @update:show="value => emit('update:show', value)"
  >
    <div class="add-task-dialog">
      <div class="add-task-toolbar">
        <tooltip trigger="hover">
          <template #trigger>
            <n-button
              quaternary
              circle
              size="small"
              :type="searchOpen || search ? 'primary' : 'default'"
              :title="t('maa.task.config.search')"
              @click="searchOpen = !searchOpen"
            >
              <n-icon><search-outlined /></n-icon>
            </n-button>
          </template>
          {{ t('maa.task.config.search') }}
        </tooltip>
        <n-input
          v-if="searchOpen"
          v-model:value="search"
          clearable
          size="small"
          class="add-task-search"
          :placeholder="t('maa.task.config.search')"
        />
        <div class="add-task-toolbar-spacer"></div>
        <tooltip trigger="hover">
          <template #trigger>
            <n-button
              quaternary
              circle
              size="small"
              :disabled="allTasks.length === 0"
              :title="t('maa.task.config.add-all')"
              @click="addAll"
            >
              <n-icon><done-all-outlined /></n-icon>
            </n-button>
          </template>
          {{ t('maa.task.config.add-all') }}
        </tooltip>
      </div>
      <div class="add-task-list" :class="{ 'is-loading': loading }">
        <template v-for="group in groups" :key="group.id || 'ungrouped'">
          <div class="add-task-group">{{ group.title }}</div>
          <div
            v-for="task in group.tasks"
            :key="task.name"
            class="add-task-row"
            :class="{ 'is-added': addedNames.has(task.name) }"
          >
            <n-checkbox
              :checked="selected.includes(task.name)"
              :disabled="addedNames.has(task.name)"
              @update:checked="checked => toggleTask(task.name, checked)"
            />
            <div class="add-task-info">
              <div class="add-task-title">
                <task-icon v-if="task.icon" :icon="task.icon" size="small"></task-icon>
                <span class="add-task-name">{{ labelMap[task.name] || task.name }}</span>
                <span
                  v-if="labelMap[task.name] && labelMap[task.name] !== task.name"
                  class="add-task-raw"
                >
                  {{ task.name }}
                </span>
                <span class="add-task-entry">{{ task.entry }}</span>
                <n-tag v-if="addedNames.has(task.name)" size="small" :bordered="false">
                  {{ t('maa.task.config.already-added') }}
                </n-tag>
                <task-description-popover
                  v-if="task.description"
                  :text="task.description"
                  :title="labelMap[task.name] || task.name"
                ></task-description-popover>
              </div>
            </div>
          </div>
        </template>
        <div v-if="filtered.length === 0" class="add-task-empty">
          {{ t('maa.task.config.no-match') }}
        </div>
      </div>
    </div>

    <template #footer>
      <n-flex justify="end" :size="8">
        <n-button @click="close">{{ t('maa.task.config.cancel') }}</n-button>
        <n-button type="primary" :disabled="selected.length === 0" @click="addSelected">
          {{ t('maa.task.config.add-selected', String(selected.length)) }}
        </n-button>
      </n-flex>
    </template>
  </n-modal>
</template>

<style scoped>
.add-task-dialog {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.add-task-toolbar {
  display: flex;
  align-items: center;
  gap: 4px;
}

.add-task-search {
  width: 220px;
  max-width: 40vw;
}

.add-task-toolbar-spacer {
  flex: 1;
}

.add-task-list {
  max-height: 55vh;
  overflow-y: auto;
  border: 1px solid var(--vscode-editorWidget-border, var(--vscode-panel-border, transparent));
}

.add-task-list.is-loading {
  opacity: 0.85;
}

.add-task-row {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 6px 8px;
  border-bottom: 1px solid var(--vscode-editorWidget-border, transparent);
}

.add-task-row:last-child {
  border-bottom: none;
}

.add-task-row.is-added {
  opacity: 0.6;
}

.add-task-info {
  flex: 1;
  min-width: 0;
}

.add-task-title {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.add-task-name {
  font-size: 13px;
  font-weight: 500;
}

.add-task-raw {
  color: var(--vscode-descriptionForeground, gray);
  font-family: var(--vscode-editor-font-family, monospace);
  font-size: 11px;
}

.add-task-group {
  position: sticky;
  top: 0;
  z-index: 1;
  padding: 4px 8px;
  background: var(--vscode-editorWidget-background, var(--vscode-panel-background, #252526));
  color: var(--vscode-descriptionForeground, gray);
  font-size: 11px;
  font-weight: 600;
}

.add-task-entry {
  color: var(--vscode-descriptionForeground, gray);
  font-family: var(--vscode-editor-font-family, monospace);
  font-size: 11px;
}

.add-task-label {
  margin-top: 2px;
  font-size: 12px;
}

.add-task-empty {
  padding: 24px;
  text-align: center;
  color: var(--vscode-descriptionForeground, inherit);
}
</style>
