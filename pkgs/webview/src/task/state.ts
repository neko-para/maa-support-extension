import { computed, ref, shallowRef, watch } from 'vue'

import {
  type ControllerRuntime,
  type Interface,
  type ResourceRuntime,
  buildControllerRuntime,
  buildResourceRuntime
} from '@nekosu/maa-pipeline-manager/logic'
import type { TaskHostState } from '@nekosu/maa-types'

import { buildControllerRuntimeBase, controllerRuntimeConstants } from '../utils/runtime'
import { filterCompatibleTasks } from '../utils/task'

const EXPANDED_KEYS_STORAGE = 'maa.taskConfig.expandedKeys'

function loadExpandedKeys(): Set<string> {
  try {
    const raw = localStorage.getItem(EXPANDED_KEYS_STORAGE)
    if (!raw) {
      return new Set()
    }
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) {
      return new Set()
    }
    return new Set(parsed.filter((key): key is string => typeof key === 'string'))
  } catch {
    return new Set()
  }
}

export const hostState = shallowRef<TaskHostState>({})
export const interfaceJson = shallowRef<Interface>({})

export const expandedKeys = ref<Set<string>>(loadExpandedKeys())

watch(expandedKeys, keys => {
  try {
    localStorage.setItem(EXPANDED_KEYS_STORAGE, JSON.stringify([...keys]))
  } catch {
    // localStorage 不可用时仅保留内存态
  }
})

export const ctrlRtBase = computed(() => {
  return buildControllerRuntimeBase(interfaceJson.value, hostState.value.interfaceConfigJson)
})

export const ctrlRt = computed<{
  rt?: ControllerRuntime
  err?: string
}>(() => {
  if (!interfaceJson.value || !hostState.value.interfaceConfigJson) {
    return {}
  }
  const rt = buildControllerRuntime(
    interfaceJson.value,
    hostState.value.interfaceConfigJson,
    controllerRuntimeConstants
  )
  return typeof rt === 'string'
    ? {
        err: rt
      }
    : {
        rt
      }
})

export const resRt = computed<{
  rt?: ResourceRuntime
  err?: string
}>(() => {
  if (!interfaceJson.value || !hostState.value.interfaceConfigJson) {
    return {}
  }
  const rt = buildResourceRuntime(interfaceJson.value, hostState.value.interfaceConfigJson)
  return typeof rt === 'string'
    ? {
        err: rt
      }
    : {
        rt
      }
})

export const tasks = computed(() => {
  return hostState.value.interfaceConfigJson?.task ?? []
})

export const allTasks = computed(() => {
  return filterCompatibleTasks(interfaceJson.value, hostState.value.interfaceConfigJson)
})

export const taskConfigs = computed(() => {
  return hostState.value.taskConfigs ?? []
})

export const activeTaskConfig = computed(() => {
  return hostState.value.activeTaskConfig
})

export function toggleExpanded(key: string | undefined) {
  if (!key) {
    return
  }
  const next = new Set(expandedKeys.value)
  if (next.has(key)) {
    next.delete(key)
  } else {
    next.add(key)
  }
  expandedKeys.value = next
}

export function setAllExpanded(keys: string[], expanded: boolean) {
  const next = new Set(expandedKeys.value)
  for (const key of keys) {
    if (!key) {
      continue
    }
    if (expanded) {
      next.add(key)
    } else {
      next.delete(key)
    }
  }
  expandedKeys.value = next
}
