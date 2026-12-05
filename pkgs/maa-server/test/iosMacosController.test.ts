import { build } from 'esbuild'
import assert from 'node:assert/strict'
import { rmSync } from 'node:fs'
import { mkdtemp } from 'node:fs/promises'
import * as os from 'node:os'
import * as path from 'node:path'
import test, { after } from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'

import {
  type ControllerRuntime,
  type Interface,
  type InterfaceConfig,
  buildControllerRuntime
} from '@nekosu/maa-pipeline-manager/logic'

const packageRoot = fileURLToPath(new URL('..', import.meta.url))

// maa.ts 依赖无扩展名的相对导入，node 无法直接加载，因此先打包再导入
const bundleDir = await mkdtemp(path.join(os.tmpdir(), 'maa-server-ios-macos-controller-'))
const bundleFile = path.join(bundleDir, 'maa.mjs')
const bundleResult = await build({
  absWorkingDir: packageRoot,
  banner: {
    js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);"
  },
  entryPoints: [path.join(packageRoot, 'src/maa.ts')],
  bundle: true,
  format: 'esm',
  logLevel: 'silent',
  outfile: bundleFile,
  platform: 'node',
  target: 'node24'
})
assert.equal(bundleResult.errors.length, 0)
const { updateCtrl, findIosDevices, findMacosWindows } = (await import(
  pathToFileURL(bundleFile).href
)) as {
  updateCtrl: (runtime: ControllerRuntime) => Promise<boolean>
  findIosDevices: () => Promise<unknown[]>
  findMacosWindows: () => Promise<unknown[]>
}
after(() => {
  rmSync(bundleDir, { recursive: true, force: true })
})

type FakeMaaOptions = {
  iosDevices?: unknown[]
  macosWindows?: unknown[]
  // false 模拟缺少 IOS/MacOS binding 的旧框架（IOS < 5.16.0，MacOS < 5.10.0）
  supported?: boolean
}

// updateCtrl 在调用时读取 globalThis.maa，因此可以注入假的 MaaFramework 绑定
function setupFakeMaa({
  iosDevices = [],
  macosWindows = [],
  supported = true
}: FakeMaaOptions = {}) {
  const createdIos: unknown[][] = []
  const createdMacos: unknown[][] = []

  class IOSController {
    static async find() {
      return iosDevices
    }

    connected = true

    constructor(...args: unknown[]) {
      createdIos.push(args)
    }

    add_sink(_callback: unknown) {}
    post_connection() {
      return { wait: async () => {} }
    }
    destroy() {}
  }

  class MacOSController {
    static async find() {
      return macosWindows
    }

    connected = true

    constructor(...args: unknown[]) {
      createdMacos.push(args)
    }

    add_sink(_callback: unknown) {}
    post_connection() {
      return { wait: async () => {} }
    }
    destroy() {}
  }

  const fakeMaa = supported
    ? {
        IOSScreencapMethod: {
          Stream: '1',
          ScreenshotService: '2',
          All: '18446744073709551615',
          Default: '18446744073709551615'
        },
        IOSConnectionMethod: { Auto: 0, USB: 1, WiFi: 2 },
        MacOSScreencapMethod: { ScreenCaptureKit: '1' },
        MacOSInputMethod: { GlobalEvent: '1', PostToPid: '2' },
        IOSController,
        MacOSController
      }
    : {}

  Object.defineProperty(globalThis, 'maa', {
    configurable: true,
    writable: true,
    value: fakeMaa
  })

  return { createdIos, createdMacos }
}

async function withPlatform<T>(platform: NodeJS.Platform, fn: () => Promise<T>): Promise<T> {
  const descriptor = Object.getOwnPropertyDescriptor(process, 'platform')
  assert.ok(descriptor)
  Object.defineProperty(process, 'platform', { configurable: true, value: platform })
  try {
    return await fn()
  } finally {
    Object.defineProperty(process, 'platform', descriptor)
  }
}

test('IOS runtime combines meta screencap/connection with config udid', () => {
  setupFakeMaa()

  const data: Interface = {
    controller: [
      {
        name: 'ios',
        type: 'IOS',
        ios: {
          udid: 'META-UDID',
          connection: 'USB',
          screencap: 'Stream|ScreenshotService',
          config: { server_port: 17423 }
        }
      }
    ]
  }
  const config: InterfaceConfig = { controller: 'ios', ios: { udid: 'CFG-UDID' } }

  const runtime = buildControllerRuntime(data, config)
  if (typeof runtime === 'string' || runtime.type !== 'ios') {
    assert.fail(`unexpected controller runtime ${JSON.stringify(runtime)}`)
  }

  // 用户选择的 udid 优先于 interface 元数据
  assert.equal(runtime.args[0], 'CFG-UDID')
  // Stream(1) | ScreenshotService(2)
  assert.equal(runtime.args[1], '3')
  // USB
  assert.equal(runtime.args[2], 1)
  assert.deepEqual(JSON.parse(runtime.args[3]), { server_port: 17423 })
})

test('IOS runtime rejects invalid screencap and connection methods', () => {
  setupFakeMaa()

  const badScreencap: Interface = {
    controller: [
      {
        name: 'ios-bad-screencap',
        type: 'IOS',
        ios: {
          udid: 'UDID',
          screencap: 'NotAMethod'
        }
      }
    ]
  }
  const badScreencapRuntime = buildControllerRuntime(badScreencap, {
    controller: 'ios-bad-screencap'
  })
  assert.equal(typeof badScreencapRuntime, 'string')

  const badConnection = {
    controller: [
      {
        name: 'ios-bad-connection',
        type: 'IOS',
        ios: {
          udid: 'UDID',
          connection: 'Bluetooth'
        }
      }
    ]
  } as unknown as Interface
  const badConnectionRuntime = buildControllerRuntime(badConnection, {
    controller: 'ios-bad-connection'
  })
  assert.equal(typeof badConnectionRuntime, 'string')
})

test('IOS controller is created by the server', async () => {
  const fake = setupFakeMaa()

  const ok = await updateCtrl({ name: 'ios', type: 'ios', args: ['UDID', '3', 0, '{}'] })

  assert.equal(ok, true)
  assert.deepEqual(fake.createdIos[0], ['UDID', '3', 0, '{}'])
})

test('IOS controller fails cleanly when the active MaaFramework is too old', async () => {
  const fake = setupFakeMaa({ supported: false })

  const ok = await updateCtrl({ name: 'ios-old', type: 'ios', args: ['OLD', '3', 0, '{}'] })

  assert.equal(ok, false)
  assert.equal(fake.createdIos.length, 0)
})

test('MacOS runtime maps meta screencap/input and config window', () => {
  setupFakeMaa()

  const data: Interface = {
    controller: [
      {
        name: 'mac',
        type: 'MacOS',
        macos: { screencap: 'ScreenCaptureKit', input: 'PostToPid' }
      }
    ]
  }
  const config: InterfaceConfig = { controller: 'mac', macos: { window_id: 12345 } }

  const runtime = buildControllerRuntime(data, config)
  if (typeof runtime === 'string' || runtime.type !== 'macos') {
    assert.fail(`unexpected controller runtime ${JSON.stringify(runtime)}`)
  }

  // window_id, ScreenCaptureKit(1), PostToPid(2)
  assert.deepEqual(runtime.args, [12345, '1', '2'])
})

test('MacOS controller is created only on macOS', async () => {
  const fake = setupFakeMaa()
  const runtime: ControllerRuntime = { name: 'mac', type: 'macos', args: [1, '1', '1'] }

  assert.equal(await withPlatform('win32', () => updateCtrl(runtime)), false)
  assert.equal(fake.createdMacos.length, 0)

  assert.equal(await withPlatform('darwin', () => updateCtrl(runtime)), true)
  assert.deepEqual(fake.createdMacos[0], [1, '1', '1'])
})

test('IOS/MacOS device discovery returns tuples from the active MaaFramework', async () => {
  setupFakeMaa({
    iosDevices: [['iPhone', 'UDID', '3', '{}', 'connected']],
    macosWindows: [['42', 'Game', 'Game Window']]
  })

  assert.deepEqual(await findIosDevices(), [['iPhone', 'UDID', '3', '{}', 'connected']])
  assert.deepEqual(await withPlatform('darwin', () => findMacosWindows()), [
    ['42', 'Game', 'Game Window']
  ])
})

test('MacOS device discovery is skipped outside macOS', async () => {
  setupFakeMaa({ macosWindows: [['42', 'Game', 'Game Window']] })

  assert.deepEqual(await withPlatform('win32', () => findMacosWindows()), [])
})

test('IOS/MacOS device discovery degrades to empty lists without support', async () => {
  setupFakeMaa({ supported: false })

  assert.deepEqual(await findIosDevices(), [])
  assert.deepEqual(await withPlatform('darwin', () => findMacosWindows()), [])
})
