import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import * as fs from 'node:fs/promises'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import * as os from 'node:os'
import * as path from 'node:path'
import test from 'node:test'

import { MaaVersionManager } from '../src/index.ts'

// 最小 npm 风格 tarball：顶层 `package/`，内含 package.json 与 index.js。
const TARBALL = Buffer.from(
  'H4sIAAAAAAAACu3T0QrCIBQGYK97CvG67DhzwiDoVaRJtJiOucKK3j1GBUOIgm0V5HdzvNqO/vyVWu/URs/RiABASonbCQDhvJ2Z4JCKFkfAEgkCIzHmUg9716gaAfT9Tni5H9B90+65q7rnvzW59rRwY+wBAGmaPs8/4WH+C74QGPXO5B1/nr/2la0bvLbGNdjjJWaTr+0bfd6j//dJC2fN0P941X8hwv4LJnnsf1/v9P9MjCo1yciqVMofT/NSqZmxuSZTctC121pDMsJoQjm5fO0mURRF0dCuBqy/EgAOAAA=',
  'base64'
)
const GOOD_INTEGRITY = 'sha512-' + createHash('sha512').update(TARBALL).digest('base64')

interface RegistryState {
  version: string
  integrity: string
  tarball: string
}

interface TestRegistry {
  registry: string
  state: RegistryState
  close: () => Promise<void>
}

function startRegistry(t: test.TestContext): Promise<TestRegistry> {
  const state: RegistryState = { version: '1.2.3', integrity: GOOD_INTEGRITY, tarball: '' }

  const server = http.createServer((req, res) => {
    const pathname = decodeURIComponent((req.url ?? '').split('?')[0] ?? '')
    const manifest = {
      name: '@maaxyz/maa-node',
      version: state.version,
      dist: { tarball: state.tarball, integrity: state.integrity }
    }
    if (pathname === '/@maaxyz/maa-node') {
      res.setHeader('content-type', 'application/json')
      res.end(
        JSON.stringify({
          versions: {
            '1.0.0': { ...manifest, version: '1.0.0' },
            '1.2.3': { ...manifest, version: '1.2.3' },
            '2.0.0': { ...manifest, version: '2.0.0' }
          }
        })
      )
    } else if (pathname === '/@maaxyz/maa-node/latest' || pathname === '/@maaxyz/maa-node/1.2.3') {
      res.setHeader('content-type', 'application/json')
      res.end(JSON.stringify(manifest))
    } else if (pathname === '/pkg.tgz') {
      res.setHeader('content-type', 'application/octet-stream')
      res.end(TARBALL)
    } else {
      res.statusCode = 404
      res.end('not found')
    }
  })

  return new Promise(resolve => {
    server.listen(0, '127.0.0.1', () => {
      const address = server.address() as AddressInfo
      state.tarball = `http://127.0.0.1:${address.port}/pkg.tgz`
      t.after(() => new Promise<void>(done => server.close(() => done())))
      resolve({
        registry: `http://127.0.0.1:${address.port}`,
        state,
        close: () => new Promise<void>(done => server.close(() => done()))
      })
    })
  })
}

class Harness extends MaaVersionManager {
  runExtract(packageSpec: string, destination: string): Promise<void> {
    return this.extract(packageSpec, destination, this.registry)
  }
}

async function makeRoot(t: test.TestContext) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'maa-version-manager-registry-'))
  t.after(async () => {
    await fs.rm(root, { recursive: true, force: true })
  })
  return root
}

test('fetchAllVersions filters by minimum version from the registry', async t => {
  const server = await startRegistry(t)
  const manager = new MaaVersionManager(await makeRoot(t), server.registry)

  const versions = (await manager.fetchAllVersions('1.2.0')).map(([version]) => version)
  assert.deepEqual(versions, ['1.2.3', '2.0.0'])
})

test('fetchLatest resolves the registry dist-tag', async t => {
  const server = await startRegistry(t)
  const manager = new MaaVersionManager(await makeRoot(t), server.registry)

  assert.equal((await manager.fetchLatest())?.version, '1.2.3')
})

test('extract downloads, verifies integrity and strips the package/ prefix', async t => {
  const server = await startRegistry(t)
  const root = await makeRoot(t)
  const manager = new Harness(root, server.registry)
  await manager.init()
  const destination = path.join(root, 'extracted')

  await manager.runExtract('@maaxyz/maa-node@1.2.3', destination)

  assert.equal(existsSync(path.join(destination, 'package.json')), true)
  assert.equal(existsSync(path.join(destination, 'index.js')), true)
  // strip:1 后不应再残留 package/ 目录
  assert.equal(existsSync(path.join(destination, 'package')), false)
  const content = JSON.parse(await fs.readFile(path.join(destination, 'package.json'), 'utf8'))
  assert.equal(content.version, '1.2.3')
})

test('extract rejects a tarball whose integrity does not match', async t => {
  const server = await startRegistry(t)
  server.state.integrity = 'sha512-' + Buffer.from('tampered').toString('base64')
  const root = await makeRoot(t)
  const manager = new Harness(root, server.registry)
  await manager.init()

  await assert.rejects(
    () => manager.runExtract('@maaxyz/maa-node@1.2.3', path.join(root, 'extracted')),
    /integrity check failed/
  )
})
