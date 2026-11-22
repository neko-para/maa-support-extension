<script setup lang="ts">
import { NButton, NCard, NFlex, NText } from 'naive-ui'
import { computed, ref } from 'vue'

import type { ToolkitJumpTarget } from '@nekosu/maa-types'

import Tooltip from '../../components/AppTooltip.vue'
import { t } from '../../utils/locale'
import { ipc } from '../ipc'
import { hostState } from '../state'

const loading = ref<string | null>(null)

const allTargets: {
  label: () => string
  target: ToolkitJumpTarget
  tooltip: () => string
  when?: () => boolean
}[] = [
  {
    label: () => t('maa.control.toolkit.open-ext-log'),
    target: 'ext-log',
    tooltip: () => t('maa.control.tooltip.open-ext-log')
  },
  {
    label: () => t('maa.control.toolkit.open-crop-tool'),
    target: 'crop-tool',
    tooltip: () => t('maa.control.tooltip.open-crop-tool')
  },
  {
    label: () => t('maa.control.toolkit.switch-maa-version'),
    target: 'switch-maa-ver',
    tooltip: () => t('maa.control.tooltip.switch-maa-version')
  },
  {
    label: () => t('maa.control.toolkit.task-config'),
    target: 'task-config',
    tooltip: () => t('maa.control.tooltip.edit-task-config'),
    when: () => !hostState.value.isMAA
  }
]

const jumpTargets = computed(() => allTargets.filter(info => !info.when || info.when()))

async function jump(target: ToolkitJumpTarget) {
  loading.value = target
  await ipc.call({
    command: 'toolkitJump',
    target
  })
  loading.value = null
}
</script>

<template>
  <n-card :title="t('maa.control.toolkit.toolkit')" size="small">
    <n-flex vertical>
      <n-flex wrap>
        <template v-for="info in jumpTargets" :key="info.target">
          <Tooltip trigger="hover">
            <template #trigger>
              <n-button
                :disabled="!!loading"
                :loading="loading === info.target"
                @click="jump(info.target)"
                size="small"
              >
                {{ info.label() }}
              </n-button>
            </template>
            {{ info.tooltip() }}
          </Tooltip>
        </template>
        <Tooltip v-if="hostState.admin !== undefined" trigger="hover">
          <template #trigger>
            <n-button
              :disabled="!!loading"
              :loading="loading === 'switch-admin'"
              @click="jump('switch-admin')"
              size="small"
              :type="hostState.admin ? 'warning' : 'default'"
              :ghost="hostState.admin"
            >
              {{ t('maa.control.toolkit.toggle-admin-mode') }}
            </n-button>
          </template>
          {{ t('maa.control.tooltip.toggle-admin') }}
        </Tooltip>
        <Tooltip v-if="hostState.debugMode !== undefined" trigger="hover">
          <template #trigger>
            <n-button
              :disabled="!!loading"
              :loading="loading === 'switch-debug-mode'"
              @click="jump('switch-debug-mode')"
              size="small"
              :type="hostState.debugMode ? 'warning' : 'default'"
              :ghost="hostState.debugMode"
            >
              {{ t('maa.control.toolkit.toggle-debug-mode') }}
            </n-button>
          </template>
          {{ t('maa.control.tooltip.toggle-debug') }}
        </Tooltip>
        <Tooltip v-if="hostState.saveDraw !== undefined" trigger="hover">
          <template #trigger>
            <n-button
              :disabled="!!loading"
              :loading="loading === 'switch-save-draw'"
              @click="jump('switch-save-draw')"
              size="small"
              :type="hostState.saveDraw ? 'warning' : 'default'"
              :ghost="hostState.saveDraw"
            >
              {{ t('maa.control.toolkit.toggle-save-draw') }}
            </n-button>
          </template>
          {{ t('maa.control.tooltip.toggle-save-draw') }}
        </Tooltip>
        <Tooltip v-if="hostState.saveOnError !== undefined" trigger="hover">
          <template #trigger>
            <n-button
              :disabled="!!loading"
              :loading="loading === 'switch-save-on-error'"
              @click="jump('switch-save-on-error')"
              size="small"
              :type="hostState.saveOnError ? 'warning' : 'default'"
              :ghost="hostState.saveOnError"
            >
              {{ t('maa.control.toolkit.toggle-save-on-error') }}
            </n-button>
          </template>
          {{ t('maa.control.tooltip.toggle-save-on-error') }}
        </Tooltip>
        <Tooltip trigger="hover">
          <template #trigger>
            <n-button
              :disabled="!!loading || hostState.shortcutTarget || !hostState.activeInterface"
              :loading="loading === 'activate-shortcuts'"
              @click="jump('activate-shortcuts')"
              size="small"
              :type="hostState.shortcutTarget ? 'primary' : 'default'"
              :ghost="hostState.shortcutTarget"
            >
              {{
                hostState.shortcutTarget
                  ? t('maa.control.toolkit.shortcuts-active')
                  : t('maa.control.toolkit.activate-shortcuts')
              }}
            </n-button>
          </template>
          {{ t('maa.control.tooltip.activate-shortcuts') }}
        </Tooltip>
      </n-flex>
      <n-text v-for="(info, idx) in hostState.fwStatus ?? []" :key="idx">
        {{ info }}
      </n-text>
    </n-flex>
  </n-card>
</template>
