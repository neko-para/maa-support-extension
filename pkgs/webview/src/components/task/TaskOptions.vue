<script setup lang="ts">
import { NFlex } from 'naive-ui'
import { computed } from 'vue'

import {
  type CheckboxOption,
  type InputOption,
  type OptionTrace,
  type SelectOption,
  type SwitchOption,
  type TaskConfig
} from '@nekosu/maa-pipeline-manager/logic'

import { buildTaskOptions } from '../../utils/task'
import TaskCheckboxOption from './TaskCheckboxOption.vue'
import TaskInputOption from './TaskInputOption.vue'
import TaskSelectOption from './TaskSelectOption.vue'
import TaskSwitchOption from './TaskSwitchOption.vue'
import { useTaskContext } from './context'

const props = defineProps<{
  task: TaskConfig
}>()

const { interfaceJson, ctrlRtBase, resRt } = useTaskContext()

const optionRows = computed<{ opt: OptionTrace; depth: number }[]>(() => {
  const options = buildTaskOptions(
    props.task,
    interfaceJson.value,
    ctrlRtBase.value,
    resRt.value.rt
  )
  const depths = new Map<string, number>()
  return options.map(opt => {
    let depth = 0
    if (opt.from === 'option') {
      depth = (depths.get(opt.origin) ?? 0) + 1
    }
    depths.set(opt.name, depth)
    return { opt, depth }
  })
})

function cast<T>(value: unknown): T {
  return value as T
}
</script>

<template>
  <n-flex vertical class="task-options">
    <template v-for="row in optionRows" :key="row.opt.name">
      <template v-if="interfaceJson.option?.[row.opt.name]">
        <template v-if="(interfaceJson.option[row.opt.name]?.type ?? 'select') === 'select'">
          <task-select-option
            :task="task"
            :opt="row.opt"
            :opt-meta="cast<SelectOption>(interfaceJson.option[row.opt.name])"
            :depth="row.depth"
          ></task-select-option>
        </template>
        <template v-else-if="interfaceJson.option[row.opt.name]?.type === 'checkbox'">
          <task-checkbox-option
            :task="task"
            :opt="row.opt"
            :opt-meta="cast<CheckboxOption>(interfaceJson.option[row.opt.name])"
            :depth="row.depth"
          ></task-checkbox-option>
        </template>
        <template v-else-if="interfaceJson.option[row.opt.name]?.type === 'input'">
          <task-input-option
            :task="task"
            :opt="row.opt"
            :opt-meta="cast<InputOption>(interfaceJson.option[row.opt.name])"
            :depth="row.depth"
          ></task-input-option>
        </template>
        <template v-else-if="interfaceJson.option[row.opt.name]?.type === 'switch'">
          <task-switch-option
            :task="task"
            :opt="row.opt"
            :opt-meta="cast<SwitchOption>(interfaceJson.option[row.opt.name])"
            :depth="row.depth"
          ></task-switch-option>
        </template>
      </template>
    </template>
  </n-flex>
</template>

<style scoped>
.task-options {
  gap: 10px;
}
</style>
