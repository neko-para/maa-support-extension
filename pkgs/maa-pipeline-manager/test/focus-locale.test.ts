import { build } from 'esbuild'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import * as path from 'node:path'
import test, { after } from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'

import type { IContentLoader } from '../src/content/loader'
import type { IContentWatcher, IContentWatcherController } from '../src/content/watch'
import type { InterfaceBundle } from '../src/interface/interface'
import type { TaskName } from '../src/utils/types'

const packageRoot = fileURLToPath(new URL('..', import.meta.url))
const cacheRoot = path.join(packageRoot, 'node_modules/.cache')

class StaticLoader implements IContentLoader {
  readonly files: Record<string, string>

  constructor(files: Record<string, string>) {
    this.files = files
  }

  async get(file: string) {
    return this.files[file] ?? null
  }
}

class StaticWatcher implements IContentWatcher {
  async watch(): Promise<IContentWatcherController> {
    return { stop() {} }
  }
}

const buildRoot = mkdir(cacheRoot, { recursive: true }).then(() =>
  mkdtemp(path.join(cacheRoot, 'focus-locale-test-'))
)

const InterfaceBundleClass = buildRoot.then(async tempRoot => {
  const outfile = path.join(tempRoot, 'interface.mjs')
  await build({
    absWorkingDir: packageRoot,
    entryPoints: [path.join(packageRoot, 'src/interface/interface.ts')],
    bundle: true,
    format: 'esm',
    logLevel: 'silent',
    outfile,
    packages: 'external',
    platform: 'node'
  })
  const module = await import(pathToFileURL(outfile).href)
  return module.InterfaceBundle as typeof InterfaceBundle
})

after(async () => {
  await rm(await buildRoot, { force: true, recursive: true })
})

function interfaceWithFocus() {
  return JSON.stringify({
    task: [
      {
        name: 'Feature',
        entry: 'FocusNode',
        pipeline_override: {
          FocusNode: {
            focus: {
              'Node.Action.Starting': '$shorthand.key',
              'Node.Action.Succeeded': {
                content: '$object.key',
                display: 'toast'
              },
              'Node.Action.Failed': {
                content: 'plain text',
                display: ['log', 'toast'],
                trace: true
              },
              'Node.PipelineNode.Succeeded': {
                trace: true
              }
            }
          }
        }
      }
    ]
  })
}

test('focus 对象写法的 content 参与国际化引用', async () => {
  const root = path.resolve(packageRoot, 'test-project')
  const interfaceFile = path.join(root, 'interface.json')
  const Bundle = await InterfaceBundleClass
  const bundle = new Bundle(
    new StaticLoader({ [interfaceFile]: interfaceWithFocus() }),
    new StaticWatcher(),
    false,
    root,
    'interface.json'
  )

  try {
    await bundle.load()

    const task = bundle.info.layer.tasks['FocusNode' as TaskName]?.[0]
    assert.ok(task)
    assert.deepEqual(
      task.info.refs
        .filter(ref => ref.type === 'task.locale' || ref.type === 'task.can_locale')
        .map(ref => ({
          type: ref.type,
          target: 'target' in ref ? ref.target : null
        }))
        .sort((a, b) => (a.target ?? '').localeCompare(b.target ?? '')),
      [
        { type: 'task.locale', target: 'object.key' },
        { type: 'task.can_locale', target: 'plain text' },
        { type: 'task.locale', target: 'shorthand.key' }
      ]
    )
  } finally {
    bundle.stop()
  }
})
