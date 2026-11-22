import { computed, shallowRef } from 'vue'

import {
  type ControllerRuntime,
  type Interface,
  type ResourceRuntime,
  buildControllerRuntime,
  buildResourceRuntime
} from '@nekosu/maa-pipeline-manager/logic'
import type { ControlHostState } from '@nekosu/maa-types'

import { buildControllerRuntimeBase, controllerRuntimeConstants } from '../utils/runtime'

export const hostState = shallowRef<ControlHostState>({})
export const interfaceJson = shallowRef<Interface>({})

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

export const controllerConfigured = computed(() => {
  return !!ctrlRt.value.rt
})

export const resourceConfigured = computed(() => {
  return !!resRt.value.rt
})

export const taskConfigured = computed(() => {
  if (!interfaceJson.value || !hostState.value.interfaceConfigJson) {
    return false
  }
  for (const task of hostState.value.interfaceConfigJson?.task ?? []) {
    const taskMeta = interfaceJson.value.task?.find(info => info.name === task.name)
    if (!taskMeta) {
      return false
    }
  }
  return true
})

export const canLaunch = computed(() => {
  return controllerConfigured.value && resourceConfigured.value && taskConfigured.value
})
