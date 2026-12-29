import assert from 'node:assert/strict'
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

import {
  type TaskConfigEntry,
  appendTaskConfigs,
  applyTaskConfigOrder,
  createTaskConfigEntry,
  ensureUniqueTaskKeys,
  loadTaskConfigsFromDir,
  parseTaskConfigFile,
  taskConfigFileName,
  taskConfigIdFromFileName,
  writeTaskConfigEntry
} from '../src/service/taskConfig.ts'

async function withTempDir(fn: (dir: string) => Promise<void>) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'mse-task-config-'))
  try {
    await fn(dir)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

test('task config file names round-trip', () => {
  assert.equal(taskConfigFileName('abc'), 'mse-abc.json')
  assert.equal(taskConfigIdFromFileName('mse-abc.json'), 'abc')
  assert.equal(taskConfigIdFromFileName('maa_pi_config.json'), null)
  assert.equal(taskConfigIdFromFileName('mse-.json'), null)
  assert.equal(taskConfigIdFromFileName('mse-a/b.json'), null)
})

test('parseTaskConfigFile accepts valid files and rejects broken ones', () => {
  const parsed = parseTaskConfigFile({
    name: '日常',
    order: 2,
    task: [{ name: '开始唤醒', option: { 关卡: '1-7' }, __key: 'k1' }]
  })
  assert.ok(parsed)
  assert.equal(parsed.name, '日常')
  assert.equal(parsed.order, 2)
  assert.equal(parsed.task.length, 1)
  assert.equal(parsed.task[0].__key, 'k1')

  assert.equal(parseTaskConfigFile(null), null)
  assert.equal(parseTaskConfigFile({}), null)
  assert.equal(parseTaskConfigFile({ name: '' }), null)
})

test('parseTaskConfigFile converts legacy option arrays', () => {
  const parsed = parseTaskConfigFile({
    name: 'legacy',
    task: [{ name: 'task', option: [{ name: '关卡', value: '1-7' }] }]
  })
  assert.ok(parsed)
  assert.deepEqual(parsed.task[0].option, { 关卡: { default: '1-7' } })
})

test('loadTaskConfigsFromDir returns empty for a missing directory', async () => {
  const result = await loadTaskConfigsFromDir(path.join(os.tmpdir(), 'mse-task-config-none'))
  assert.deepEqual(result.entries, [])
  assert.deepEqual(result.failed, [])
})

test('write/read round-trip keeps task, order and name', async () => {
  await withTempDir(async dir => {
    const entry = createTaskConfigEntry('日常', 3)
    entry.task.push({ name: '开始唤醒', option: { 关卡: '1-7' }, __key: 'k1' })
    await writeTaskConfigEntry(dir, entry)

    const names = await readdir(dir)
    assert.deepEqual(names, ['mse-' + entry.id + '.json'])
    assert.ok(!names.some(name => name.endsWith('.tmp')))

    const loaded = await loadTaskConfigsFromDir(dir)
    assert.equal(loaded.failed.length, 0)
    assert.equal(loaded.dirty.length, 0)
    assert.equal(loaded.entries.length, 1)
    assert.equal(loaded.entries[0].name, '日常')
    assert.equal(loaded.entries[0].order, 3)
    assert.equal(loaded.entries[0].task[0].option?.['关卡'], '1-7')
  })
})

test('loadTaskConfigsFromDir skips broken files without dropping others', async () => {
  await withTempDir(async dir => {
    const good = createTaskConfigEntry('good', 0)
    await writeTaskConfigEntry(dir, good)
    await writeFile(path.join(dir, 'mse-broken.json'), '{ not json')
    await writeFile(path.join(dir, 'maa_pi_config.json'), '{}')

    const loaded = await loadTaskConfigsFromDir(dir)
    assert.equal(loaded.entries.length, 1)
    assert.equal(loaded.entries[0].name, 'good')
    assert.deepEqual(loaded.failed, ['mse-broken.json'])
  })
})

test('missing or duplicated order is normalized and reported dirty', async () => {
  await withTempDir(async dir => {
    await writeFile(path.join(dir, 'mse-a.json'), JSON.stringify({ name: 'a', task: [] }, null, 4))
    await writeFile(
      path.join(dir, 'mse-b.json'),
      JSON.stringify({ name: 'b', order: 0, task: [] }, null, 4)
    )

    const loaded = await loadTaskConfigsFromDir(dir)
    assert.deepEqual(
      loaded.entries.map(entry => [entry.id, entry.order]),
      [
        ['b', 0],
        ['a', 1]
      ]
    )
    assert.deepEqual(loaded.dirty, ['a'])
  })
})

test('ensureUniqueTaskKeys makes keys unique across configurations', () => {
  const first = createTaskConfigEntry('first', 0)
  first.task = [{ name: 'a', __key: 'same' }, { name: 'b' }]
  const second = createTaskConfigEntry('second', 1)
  second.task = [{ name: 'c', __key: 'same' }]

  const changed = ensureUniqueTaskKeys([first, second])
  assert.deepEqual(changed, new Set([first.id, second.id]))
  assert.notEqual(first.task[0].__key, second.task[0].__key)
  assert.ok(first.task[1].__key)
  assert.equal(new Set([first.task[0].__key, first.task[1].__key, second.task[0].__key]).size, 3)
})

test('appendTaskConfigs allows repeated task names with independent keys and options', () => {
  const entry = createTaskConfigEntry('same-name', 0)
  assert.equal(appendTaskConfigs(entry.task, ['开始唤醒', '开始唤醒']), true)
  assert.deepEqual(
    entry.task.map(task => task.name),
    ['开始唤醒', '开始唤醒']
  )
  assert.notEqual(entry.task[0].__key, entry.task[1].__key)
  assert.deepEqual(entry.task[0].option, {})
  assert.deepEqual(entry.task[1].option, {})
  assert.equal(appendTaskConfigs(entry.task, ['']), false)
  assert.equal(entry.task.length, 2)
})

test('applyTaskConfigOrder reorders entries and rejects invalid id sets', () => {
  const first = createTaskConfigEntry('first', 0)
  const second = createTaskConfigEntry('second', 1)
  const entries: TaskConfigEntry[] = [first, second]

  const reordered = applyTaskConfigOrder(entries, [second.id, first.id])
  assert.ok(reordered)
  assert.deepEqual(
    reordered.map(entry => [entry.id, entry.order]),
    [
      [second.id, 0],
      [first.id, 1]
    ]
  )
  assert.equal(applyTaskConfigOrder(entries, [first.id]), null)
  assert.equal(applyTaskConfigOrder(entries, [first.id, first.id]), null)
})
