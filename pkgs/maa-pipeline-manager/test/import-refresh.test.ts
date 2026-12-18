import { build } from 'esbuild'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import * as path from 'node:path'
import test, { after } from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'

import type { IContentLoader } from '../src/content/loader'
import type {
  IContentWatcher,
  IContentWatcherController,
  IContentWatcherDelegate
} from '../src/content/watch'
import type { InterfaceBundle } from '../src/interface/interface'

const packageRoot = fileURLToPath(new URL('..', import.meta.url))
const cacheRoot = path.join(packageRoot, 'node_modules/.cache')

class MutableLoader implements IContentLoader {
  readonly files: Record<string, string>

  constructor(files: Record<string, string>) {
    this.files = files
  }

  async get(file: string) {
    return this.files[file] ?? null
  }
}

type WatchedFile = {
  delegate: IContentWatcherDelegate
  stopped: boolean
}

class RecordingWatcher implements IContentWatcher {
  readonly watched = new Map<string, WatchedFile>()

  async watch(
    root: string,
    _isFile: boolean,
    delegate: IContentWatcherDelegate
  ): Promise<IContentWatcherController> {
    const entry = { delegate, stopped: false }
    this.watched.set(root, entry)
    return {
      stop() {
        entry.stopped = true
      }
    }
  }
}

const buildRoot = mkdir(cacheRoot, { recursive: true }).then(() =>
  mkdtemp(path.join(cacheRoot, 'import-refresh-test-'))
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

test('切换资源路径后仍监视 import 文件并刷新解析结果', async () => {
  const root = path.resolve(packageRoot, 'test-project')
  const interfaceFile = path.join(root, 'interface.json')
  const importedFile = path.join(root, 'imported.json')
  const files: Record<string, string> = {
    [interfaceFile]: JSON.stringify({
      controller: [{ name: 'Ctrl' }],
      resource: [{ name: 'Res', path: ['./resource'] }],
      import: ['imported.json']
    }),
    [importedFile]: JSON.stringify({
      option: {
        Flag: {
          type: 'switch',
          label: '$flag.label',
          cases: [{ name: 'On' }]
        }
      }
    })
  }
  const watcher = new RecordingWatcher()
  const Bundle = await InterfaceBundleClass
  const bundle = new Bundle(new MutableLoader(files), watcher, false, root, 'interface.json')
  const imported = new Promise<void>(resolve => {
    bundle.once('slaveInterfaceChanged', resolve)
  })

  try {
    await bundle.load()
    await imported

    const importWatcher = watcher.watched.get(importedFile)
    assert.ok(importWatcher)

    await bundle.switchActive('Ctrl', 'Res')
    assert.equal(importWatcher.stopped, false)

    const before = bundle.info.layer.mergedRefs
      .filter(ref => ref.file === importedFile && ref.type === 'task.locale')
      .map(ref => ref.location.offset)
    assert.deepEqual(before, [files[importedFile].indexOf('"$flag.label"')])

    files[importedFile] = files[importedFile].replace('{', '{\n\n')
    importWatcher.delegate.fileChanged(importedFile)
    await bundle.flush(true)

    const after = bundle.info.layer.mergedRefs
      .filter(ref => ref.file === importedFile && ref.type === 'task.locale')
      .map(ref => ref.location.offset)
    assert.deepEqual(after, [before[0] + 2])
  } finally {
    bundle.stop()
  }
})
