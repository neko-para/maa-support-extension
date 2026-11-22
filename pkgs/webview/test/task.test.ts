import assert from 'node:assert/strict'
import test from 'node:test'

import type { InterfaceConfig, TaskConfig } from '@nekosu/maa-pipeline-manager/logic'

import {
  filterCompatibleTasks,
  isTaskCompatible,
  moveKey,
  summarizeTask
} from '../src/utils/task.ts'

const interfaceJson = {
  task: [
    { name: 'common', entry: 'common', option: ['关卡', '开关', '多选', '输入'] },
    { name: 'adb-only', entry: 'adb-only', controller: ['adb'] },
    { name: 'res-only', entry: 'res-only', resource: ['res-a'] }
  ],
  option: {
    关卡: {
      type: 'select' as const,
      cases: [{ name: '1-7' }, { name: 'CE-6' }]
    },
    开关: {
      type: 'switch' as const,
      cases: [{ name: 'Yes' }, { name: 'No' }],
      default_case: 'No'
    },
    多选: {
      type: 'checkbox' as const,
      cases: [{ name: 'x' }, { name: 'y' }]
    },
    输入: {
      type: 'input' as const,
      inputs: [{ name: '次数' }]
    }
  }
}

test('moveKey handles before/after insertion', () => {
  assert.deepEqual(moveKey(['a', 'b', 'c'], 0, 2, true), ['b', 'a', 'c'])
  assert.deepEqual(moveKey(['a', 'b', 'c'], 0, 2, false), ['b', 'c', 'a'])
  assert.deepEqual(moveKey(['a', 'b', 'c'], 2, 0, true), ['c', 'a', 'b'])
  assert.deepEqual(moveKey(['a', 'b', 'c'], 2, 0, false), ['a', 'c', 'b'])
  assert.deepEqual(moveKey(['a', 'b', 'c'], 1, 1, false), ['a', 'b', 'c'])
})

test('isTaskCompatible filters by controller and resource', () => {
  const adbConfig: InterfaceConfig = { controller: 'adb', resource: 'res-a' }
  assert.equal(isTaskCompatible(interfaceJson, adbConfig, { name: 'common' }), true)
  assert.equal(isTaskCompatible(interfaceJson, adbConfig, { name: 'adb-only' }), true)
  assert.equal(isTaskCompatible(interfaceJson, adbConfig, { name: 'res-only' }), true)
  assert.equal(isTaskCompatible(interfaceJson, adbConfig, { name: 'missing' }), false)

  const win32Config: InterfaceConfig = { controller: 'win32', resource: 'res-b' }
  assert.equal(isTaskCompatible(interfaceJson, win32Config, { name: 'adb-only' }), false)
  assert.equal(isTaskCompatible(interfaceJson, win32Config, { name: 'res-only' }), false)
  assert.equal(isTaskCompatible(interfaceJson, win32Config, { name: 'common' }), true)

  const fixedConfig: InterfaceConfig = { controller: '$fixed', resource: 'res-a' }
  assert.equal(isTaskCompatible(interfaceJson, fixedConfig, { name: 'adb-only' }), true)
})

test('filterCompatibleTasks keeps only compatible entries', () => {
  const names = filterCompatibleTasks(interfaceJson, {
    controller: 'adb',
    resource: 'res-a'
  }).map(task => task.name)
  assert.deepEqual(names, ['common', 'adb-only', 'res-only'])
})

test('summarizeTask renders effective option values', () => {
  const task: TaskConfig = {
    name: 'common',
    option: {
      关卡: '1-7',
      多选: ['x', 'y'],
      输入: { 次数: '3' }
    }
  }
  const summary = summarizeTask(task, interfaceJson, { name: 'adb' }, { name: 'res-a', paths: [] })
  assert.deepEqual(summary, [
    { name: '关卡', value: '1-7' },
    { name: '开关', value: 'No' },
    { name: '多选', value: 'x, y' },
    { name: '输入', value: '次数=3' }
  ])
})

test('summarizeTask returns empty when runtime is unavailable', () => {
  assert.deepEqual(summarizeTask({ name: 'common' }, interfaceJson, null, undefined), [])
})
