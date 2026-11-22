<script setup lang="ts">
import hljs from 'highlight.js/lib/core'
import json from 'highlight.js/lib/languages/json'
import { NConfigProvider, NDialogProvider, NFlex, NScrollbar } from 'naive-ui'
import { computed } from 'vue'

import { provideTaskContext } from '../components/task/context'
import { useTheme } from '../utils/theme'
import { ipc } from './ipc'
import { ctrlRtBase, hostState, interfaceJson, resRt } from './state'
import ControllerView from './views/ControllerView.vue'
import EvalView from './views/EvalView.vue'
import InterfaceView from './views/InterfaceView.vue'
import ResourceView from './views/ResourceView.vue'
import TaskView from './views/TaskView.vue'
import ToolkitView from './views/ToolkitView.vue'

const { loaded, theme, themeOverride } = useTheme('view')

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
  }
})

hljs.registerLanguage('json', json)
</script>

<template>
  <template v-if="loaded">
    <n-scrollbar>
      <n-config-provider :theme="theme" :theme-overrides="themeOverride" :hljs="hljs">
        <n-dialog-provider>
          <n-flex vertical>
            <toolkit-view></toolkit-view>
            <interface-view></interface-view>
            <controller-view></controller-view>
            <resource-view></resource-view>
            <task-view v-if="!hostState.isMAA"></task-view>
            <eval-view v-if="hostState.isMAA"></eval-view>
          </n-flex>
        </n-dialog-provider>
      </n-config-provider>
    </n-scrollbar>
  </template>
</template>
