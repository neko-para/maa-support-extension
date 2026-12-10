import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import * as fs from 'node:fs/promises'
import * as path from 'node:path'
import { lock } from 'proper-lockfile'
import semVerCompare from 'semver/functions/compare.js'
import * as tar from 'tar'

export type NpmRegistryType = keyof typeof MaaVersionManager.registries

/** npm registry 中单个版本条目的最小可用结构。 */
export interface MaaPackageManifest {
  name?: string
  version: string
  dist?: {
    tarball?: string
    integrity?: string
    [key: string]: unknown
  }
  [key: string]: unknown
}

interface PackumentLike {
  versions?: Record<string, MaaPackageManifest>
  'dist-tags'?: Record<string, string>
  [key: string]: unknown
}

const MAA_NODE_PACKAGE = '@maaxyz/maa-node'
const REQUEST_TIMEOUT_MS = 30_000
const REQUEST_RETRIES = 2

export class MaaVersionManager {
  static readonly registries = {
    npm: 'https://registry.npmjs.org',
    cnpm: 'https://registry.npmmirror.com'
  } as const
  static isValidRegistryType(key: unknown): key is NpmRegistryType {
    return typeof key === 'string' && Object.keys(MaaVersionManager.registries).includes(key)
  }

  root: string
  registry: string
  private proxyDispatcher: Promise<unknown> | undefined

  get downloadPath() {
    return path.join(this.root, 'download')
  }

  get installPath() {
    return path.join(this.root, 'install')
  }

  constructor(root: string, registry: string = MaaVersionManager.registries.npm) {
    this.root = root
    this.registry = registry
  }

  async init() {
    await fs.mkdir(this.downloadPath, { recursive: true })
    await fs.mkdir(this.installPath, { recursive: true })
  }

  lock(): Promise<(() => Promise<void>) | null> {
    return lock(this.root).then(
      release => release,
      () => null
    )
  }

  versionFolder(version: string) {
    return path.join(this.installPath, version)
  }

  moduleFolder(version: string) {
    return path.join(this.installPath, version, 'node_modules')
  }

  private loaderFolder(versionFolder: string) {
    return path.join(versionFolder, 'node_modules', '@maaxyz', 'maa-node')
  }

  private binaryFolder(versionFolder: string) {
    return path.join(
      versionFolder,
      'node_modules',
      '@maaxyz',
      `maa-node-${process.platform}-${process.arch}`
    )
  }

  private isPrepared(versionFolder: string) {
    return (
      existsSync(path.join(versionFolder, 'timestamp')) &&
      existsSync(this.loaderFolder(versionFolder)) &&
      existsSync(this.binaryFolder(versionFolder))
    )
  }

  /** registry 中 scoped 包名需要把 `/` 编码成 `%2f`。 */
  private encodeName(name: string) {
    return name.replace('/', '%2f')
  }

  private registryUrl(registry: string, suffix: string) {
    return `${registry.replace(/\/+$/, '')}/${suffix}`
  }

  /**
   * 仅在配置了代理环境变量时才按需加载 undici 的 EnvHttpProxyAgent，
   * 以保留 old-pacote（make-fetch-happen）读取 HTTP(S)_PROXY 的行为。
   * 加载失败时静默降级为直连，不阻断安装。
   */
  private getProxyDispatcher(): Promise<unknown> {
    const env = process.env
    const hasProxy = Boolean(env.HTTP_PROXY ?? env.http_proxy ?? env.HTTPS_PROXY ?? env.https_proxy)
    if (!hasProxy) {
      return Promise.resolve(undefined)
    }
    return (this.proxyDispatcher ??= (async () => {
      try {
        const { EnvHttpProxyAgent } = await import('undici')
        return new EnvHttpProxyAgent()
      } catch {
        return undefined
      }
    })())
  }

  private async withRetry<T>(run: () => Promise<T>): Promise<T> {
    let lastError: unknown
    for (let attempt = 0; attempt <= REQUEST_RETRIES; attempt += 1) {
      try {
        return await run()
      } catch (error) {
        lastError = error
        if (attempt < REQUEST_RETRIES) {
          await new Promise(resolve => setTimeout(resolve, 200 * (attempt + 1)))
        }
      }
    }
    throw lastError
  }

  private async request(url: string, init: RequestInit = {}): Promise<Response> {
    const dispatcher = await this.getProxyDispatcher()
    return await this.withRetry(async () => {
      const options = {
        ...init,
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        ...(dispatcher ? { dispatcher } : {})
      }
      return await fetch(url, options as unknown as RequestInit)
    })
  }

  private async jsonGet<T>(url: string): Promise<T> {
    const response = await this.request(url, {
      headers: { accept: 'application/json' }
    })
    if (!response.ok) {
      throw new Error(`request failed: ${response.status} ${response.statusText} (${url})`)
    }
    return (await response.json()) as T
  }

  private async fetchManifest(
    name: string,
    version: string,
    registry: string
  ): Promise<MaaPackageManifest> {
    const url = this.registryUrl(
      registry,
      `${this.encodeName(name)}/${encodeURIComponent(version)}`
    )
    return await this.jsonGet<MaaPackageManifest>(url)
  }

  private verifyIntegrity(data: Uint8Array, integrity: string, packageSpec: string) {
    for (const entry of integrity.trim().split(/\s+/)) {
      const separator = entry.indexOf('-')
      if (separator <= 0) {
        continue
      }
      const algorithm = entry.slice(0, separator)
      const expected = entry.slice(separator + 1)
      let actual: string
      try {
        actual = createHash(algorithm).update(data).digest('base64')
      } catch {
        continue
      }
      if (actual === expected) {
        return
      }
    }
    throw new Error(`integrity check failed for ${packageSpec}`)
  }

  private isUnsafeEntryPath(entryPath: string) {
    if (entryPath.startsWith('/') || entryPath.startsWith('\\') || /^[a-zA-Z]:/.test(entryPath)) {
      return true
    }
    return entryPath.replace(/\\/g, '/').split('/').includes('..')
  }

  protected async extract(packageSpec: string, destination: string, registry = this.registry) {
    const at = packageSpec.lastIndexOf('@')
    if (at <= 0 || at === packageSpec.length - 1) {
      throw new Error(`invalid package spec: ${packageSpec}`)
    }
    const name = packageSpec.slice(0, at)
    const version = packageSpec.slice(at + 1)

    const manifest = await this.fetchManifest(name, version, registry)
    const tarballUrl = manifest.dist?.tarball
    if (!tarballUrl) {
      throw new Error(`no tarball url in registry manifest for ${packageSpec}`)
    }

    const response = await this.request(tarballUrl, {
      headers: { accept: 'application/octet-stream' }
    })
    if (!response.ok) {
      throw new Error(
        `tarball download failed: ${response.status} ${response.statusText} (${tarballUrl})`
      )
    }
    const data = new Uint8Array(await response.arrayBuffer())
    if (manifest.dist?.integrity) {
      this.verifyIntegrity(data, manifest.dist.integrity, packageSpec)
    }

    // tar@8 的 extract 要求 cwd 已存在；npm tarball 顶层是 `package/`，需要 strip 一层。
    await fs.mkdir(destination, { recursive: true })
    await tar.extract({
      input: data,
      cwd: destination,
      strip: 1,
      filter: entryPath => !this.isUnsafeEntryPath(entryPath)
    })
  }

  protected async commitInstall(stagingFolder: string, versionFolder: string) {
    await fs.rename(stagingFolder, versionFolder)
  }

  async fetchAllLocalVersions() {
    const release = await this.lock()
    if (!release) {
      return []
    }

    const localVersions = (await fs.readdir(this.installPath, { withFileTypes: true }))
      .filter(info => info.isDirectory())
      .map(info => info.name)
    await release()
    return localVersions
  }

  async fetchAllVersions(minimumVersion: string): Promise<[string, MaaPackageManifest][]> {
    const registry = this.registry
    const release = await this.lock()
    if (!release) {
      return []
    }

    try {
      const packument = await this.jsonGet<PackumentLike>(
        this.registryUrl(registry, this.encodeName(MAA_NODE_PACKAGE))
      )
      const versions = packument.versions ?? {}
      return Object.entries(versions).filter(([version]) => {
        return semVerCompare(version, minimumVersion) !== -1
      })
    } catch {
      return []
    } finally {
      await release()
    }
  }

  async fetchLatest(): Promise<MaaPackageManifest | null> {
    const registry = this.registry
    const release = await this.lock()
    if (!release) {
      return null
    }

    try {
      return await this.jsonGet<MaaPackageManifest>(
        this.registryUrl(registry, `${this.encodeName(MAA_NODE_PACKAGE)}/latest`)
      )
    } catch {
      return null
    } finally {
      await release()
    }
  }

  async prepare(
    version: string,
    progress: (
      msg: 'prepare-folder' | 'download-scripts' | 'download-binary' | 'move-folders' | 'finish'
    ) => void
  ) {
    const registry = this.registry
    const versionFolder = this.versionFolder(version)

    const release = await this.lock()
    if (!release) {
      return false
    }

    let stagingFolder: string | null = null
    let progressStarted = false

    try {
      if (this.isPrepared(versionFolder)) {
        await fs.writeFile(path.join(versionFolder, 'timestamp'), Date.now().toString())
        return true
      }

      if (existsSync(versionFolder)) {
        await fs.rm(versionFolder, { recursive: true, force: true })
      }

      progress('prepare-folder')
      progressStarted = true

      stagingFolder = await fs.mkdtemp(path.join(this.installPath, '.prepare-'))
      await fs.mkdir(path.join(stagingFolder, 'node_modules', '@maaxyz'), { recursive: true })

      progress('download-scripts')
      const loaderFolder = this.loaderFolder(stagingFolder)
      await fs.mkdir(loaderFolder)
      await this.extract(`@maaxyz/maa-node@${version}`, loaderFolder, registry)

      progress('download-binary')
      const binaryFolder = this.binaryFolder(stagingFolder)
      await fs.mkdir(binaryFolder)
      await this.extract(
        `@maaxyz/maa-node-${process.platform}-${process.arch}@${version}`,
        binaryFolder,
        registry
      )

      progress('move-folders')
      await fs.writeFile(path.join(stagingFolder, 'timestamp'), Date.now().toString())
      await this.commitInstall(stagingFolder, versionFolder)
      stagingFolder = null

      return true
    } catch {
      return false
    } finally {
      try {
        if (stagingFolder) {
          await fs.rm(stagingFolder, { recursive: true, force: true })
        }
      } finally {
        try {
          if (progressStarted) {
            progress('finish')
          }
        } finally {
          await release()
        }
      }
    }
  }

  async cleanUnused(skipVersions: string[] = []) {
    const release = await this.lock()
    if (!release) {
      return
    }

    for (const info of await fs.readdir(this.installPath, { withFileTypes: true })) {
      if (!info.isDirectory()) {
        continue
      }
      if (skipVersions.includes(info.name)) {
        continue
      }
      const versionFolder = this.versionFolder(info.name)
      const timestampFile = path.join(versionFolder, 'timestamp')
      if (existsSync(timestampFile)) {
        const content = await fs.readFile(timestampFile, 'utf8')
        const delta = Date.now() - parseInt(content)

        if (delta > 7 * 24 * 60 * 60 * 1000) {
          await fs.rm(versionFolder, { recursive: true })
        }
      } else {
        await fs.rm(versionFolder, { recursive: true })
      }
    }
    await release()
  }
}
