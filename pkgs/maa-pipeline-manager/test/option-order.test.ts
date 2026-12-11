import { build } from 'esbuild'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import * as path from 'node:path'
import test, { after } from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'

import type {
  ControllerRuntimeBase,
  Interface,
  ResourceRuntime,
  TaskConfig
} from '../src/logic/index.ts'

const packageRoot = fileURLToPath(new URL('..', import.meta.url))
const cacheRoot = path.join(packageRoot, 'node_modules/.cache')

const buildRoot = mkdir(cacheRoot, { recursive: true }).then(() =>
  mkdtemp(path.join(cacheRoot, 'option-order-test-'))
)

type LogicModule = typeof import('../src/logic/index.ts')

const logic = buildRoot.then(async tempRoot => {
  const outfile = path.join(tempRoot, 'logic.mjs')
  await build({
    absWorkingDir: packageRoot,
    entryPoints: [path.join(packageRoot, 'src/logic/index.ts')],
    bundle: true,
    format: 'esm',
    logLevel: 'silent',
    outfile,
    platform: 'node'
  })
  return (await import(pathToFileURL(outfile).href)) as LogicModule
})

after(async () => {
  await rm(await buildRoot, { force: true, recursive: true })
})

const ctrlRt: ControllerRuntimeBase = { name: 'Ctrl' }
const resRt: ResourceRuntime = { name: 'Res', paths: [] }

function taskConfig(option: Record<string, unknown> = {}): TaskConfig {
  return { name: 'Task', __key: 'k1', option } as TaskConfig
}

test('嵌套选项按深度优先展开，子项紧跟父项而非排到末尾', async () => {
  const { buildOption } = await logic
  const data: Interface = {
    task: [{ name: 'Task', entry: 'Task_entry', option: ['A', 'B'] }],
    option: {
      A: {
        type: 'select',
        default_case: 'a1',
        cases: [{ name: 'a1', option: ['A1'] }]
      },
      A1: {
        type: 'select',
        default_case: 'x',
        cases: [{ name: 'x', option: ['A1a'] }]
      },
      A1a: {
        type: 'select',
        default_case: 'y',
        cases: [{ name: 'y' }]
      },
      B: {
        type: 'switch',
        default_case: 'Yes',
        cases: [{ name: 'Yes' }, { name: 'No' }]
      }
    }
  }

  const result = buildOption(data, taskConfig(), ctrlRt, resRt)
  assert.ok(Array.isArray(result))
  assert.deepEqual(
    result.map(opt => [opt.name, opt.from, opt.origin]),
    [
      ['A', 'task', 'Task'],
      ['A1', 'option', 'A'],
      ['A1a', 'option', 'A1'],
      ['B', 'task', 'Task']
    ]
  )
})

test('checkbox 多个 case 的子选项按 case 定义顺序深度优先展开', async () => {
  const { buildOption } = await logic
  const data: Interface = {
    task: [{ name: 'Task', entry: 'Task_entry', option: ['Multi'] }],
    option: {
      Multi: {
        type: 'checkbox',
        default_case: ['c1', 'c2'],
        cases: [
          { name: 'c1', option: ['C1'] },
          { name: 'c2', option: ['C2'] }
        ]
      },
      C1: { type: 'select', default_case: 'on', cases: [{ name: 'on' }] },
      C2: { type: 'select', default_case: 'on', cases: [{ name: 'on' }] }
    }
  }

  const result = buildOption(data, taskConfig({ Multi: ['c1', 'c2'] }), ctrlRt, resRt)
  assert.ok(Array.isArray(result))
  assert.deepEqual(
    result.map(opt => [opt.name, opt.from, opt.origin]),
    [
      ['Multi', 'task', 'Task'],
      ['C1', 'option', 'Multi'],
      ['C2', 'option', 'Multi']
    ]
  )
})

test('pipeline_override 按深度优先顺序合并，子项在父项之后', async () => {
  const { buildTask } = await logic
  const data: Interface = {
    task: [
      {
        name: 'Task',
        entry: 'Task_entry',
        pipeline_override: { Node: { source: 'task' } },
        option: ['A', 'B']
      }
    ],
    option: {
      A: {
        type: 'select',
        default_case: 'a1',
        cases: [{ name: 'a1', option: ['A1'], pipeline_override: { Node: { source: 'A' } } }]
      },
      A1: {
        type: 'select',
        default_case: 'x',
        cases: [{ name: 'x', option: ['A1a'], pipeline_override: { Node: { source: 'A1' } } }]
      },
      A1a: {
        type: 'select',
        default_case: 'y',
        cases: [{ name: 'y', pipeline_override: { Node: { source: 'A1a' } } }]
      },
      B: {
        type: 'switch',
        default_case: 'Yes',
        cases: [{ name: 'Yes', pipeline_override: { Node: { source: 'B' } } }, { name: 'No' }]
      }
    }
  }

  const result = buildTask(data, taskConfig(), ctrlRt as never, resRt)
  assert.ok(Array.isArray(result))
  assert.deepEqual(
    result.map(x => (x as { Node?: { source?: string } }).Node?.source),
    ['task', 'A', 'A1', 'A1a', 'B']
  )
})
