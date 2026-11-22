import type { TaskTranslator } from './context'

/** 选项 / case 的 label 翻译缓存；key 带语言包版本，切换语言后自动失效 */
const cache = new Map<string, string>()
let cacheVersion = -1

function syncVersion(version: number) {
  if (cacheVersion === version) {
    return
  }
  cacheVersion = version
  cache.clear()
}

export async function resolveLabel(
  translate: TaskTranslator,
  version: number,
  raw?: string
): Promise<string> {
  if (!raw) {
    return ''
  }
  if (!raw.startsWith('$')) {
    return raw
  }
  syncVersion(version)
  const key = `${version}\u0000${raw}`
  const cached = cache.get(key)
  if (cached !== undefined) {
    return cached
  }
  const text = await translate(raw)
  cache.set(key, text)
  return text
}
