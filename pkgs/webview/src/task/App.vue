<script setup lang="ts">
import { NAlert, NConfigProvider, NDialogProvider, NMessageProvider } from 'naive-ui'
import { computed } from 'vue'

import type { TaskResolvedDescription } from '@nekosu/maa-types'

import { provideTaskContext } from '../components/task/context'
import { t } from '../utils/locale'
import { useTheme } from '../utils/theme'
import { ipc } from './ipc'
import { ctrlRtBase, hostState, interfaceJson, resRt } from './state'
import TaskConfigView from './views/TaskConfigView.vue'

const { loaded, theme, themeOverride } = useTheme('panel')

provideTaskContext({
  interfaceJson,
  interfaceLocaleVersion: computed(() => hostState.value.interfaceLocaleVersion ?? 0),
  ctrlRtBase,
  resRt,
  send: data => ipc.send(data),
  translate: async key => {
    if (!key) {
      return ''
    }
    return (await ipc.call({ command: 'translate', key })) as string
  },
  resolveIcon: async path => (await ipc.call({ command: 'resolveIcon', path })) as string | null,
  resolveAsset: async (path, base) =>
    (await ipc.call({ command: 'resolveAsset', path, base })) as string | null,
  resolveDescription: async text =>
    (await ipc.call({ command: 'resolveDescription', text })) as TaskResolvedDescription
})
</script>

<template>
  <template v-if="loaded">
    <n-config-provider :theme="theme" :theme-overrides="themeOverride">
      <n-dialog-provider>
        <n-message-provider>
          <div class="task-root">
            <n-alert
              v-if="(hostState.taskConfigErrors ?? []).length > 0"
              type="warning"
              :show-icon="false"
              class="task-config-alert"
            >
              {{ t('maa.task.config.broken-files', (hostState.taskConfigErrors ?? []).join(', ')) }}
            </n-alert>
            <task-config-view />
          </div>
        </n-message-provider>
      </n-dialog-provider>
    </n-config-provider>
  </template>
</template>

<style scoped>
.task-root {
  display: flex;
  flex-direction: column;
  height: 100vh;
  min-height: 0;
  overflow: hidden;
  box-sizing: border-box;
  color: var(--vscode-foreground, inherit);
  background: var(--vscode-editor-background, var(--vscode-panel-background, transparent));
}

.task-config-alert {
  margin: 8px 8px 0 8px;
}
</style>
