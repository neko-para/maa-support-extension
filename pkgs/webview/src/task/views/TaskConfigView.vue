<script setup lang="ts">
import { ref } from 'vue'

import AddTaskDialog from '../components/AddTaskDialog.vue'
import ConfigTabBar from '../components/ConfigTabBar.vue'
import TaskList from '../components/TaskList.vue'
import TaskToolbar from '../components/TaskToolbar.vue'
import { tasks } from '../state'

const showAddDialog = ref(false)
</script>

<template>
  <div class="task-config-view">
    <config-tab-bar />
    <task-toolbar @open-add="showAddDialog = true" />
    <task-list :tasks="tasks" @open-add="showAddDialog = true" />
    <add-task-dialog v-model:show="showAddDialog" />
  </div>
</template>

<style scoped>
.task-config-view {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 8px;
  min-height: 0;
  padding: 8px;
  box-sizing: border-box;
}
</style>
