import * as fs from 'fs/promises'
import * as path from 'node:path'
import { v4 } from 'uuid'

import type { OptionsConfig, TaskConfig } from '@nekosu/maa-pipeline-manager'

/** 单个任务配置文件（extension 私有，不属 MaaFW），文件名 `mse-<id>.json` */
export type TaskConfigFile = {
  version: 1
  name: string
  order: number
  task: TaskConfig[]
}

export type TaskConfigEntry = TaskConfigFile & { id: string }

export type ParsedTaskConfigFile = Omit<TaskConfigFile, 'order'> & { order?: number }

export const taskConfigFilePrefix = 'mse-'
export const taskConfigFileSuffix = '.json'

export function taskConfigFileName(id: string) {
  return `${taskConfigFilePrefix}${id}${taskConfigFileSuffix}`
}

export function taskConfigIdFromFileName(fileName: string) {
  if (!fileName.startsWith(taskConfigFilePrefix) || !fileName.endsWith(taskConfigFileSuffix)) {
    return null
  }
  const id = fileName.slice(
    taskConfigFilePrefix.length,
    fileName.length - taskConfigFileSuffix.length
  )
  if (!id || id.includes('/') || id.includes('\\')) {
    return null
  }
  return id
}

function normalizeTask(raw: unknown): TaskConfig | null {
  if (typeof raw !== 'object' || raw === null) {
    return null
  }
  const data = raw as Record<string, unknown>
  if (typeof data.name !== 'string' || !data.name) {
    return null
  }
  const task: TaskConfig = { name: data.name }
  if (typeof data.__key === 'string' && data.__key) {
    task.__key = data.__key
  }
  const option = data.option
  if (Array.isArray(option)) {
    const converted: OptionsConfig = {}
    for (const item of option) {
      if (typeof item !== 'object' || item === null) {
        continue
      }
      const entry = item as Record<string, unknown>
      if (typeof entry.name !== 'string' || !entry.name) {
        continue
      }
      converted[entry.name] = {
        default: typeof entry.value === 'string' ? entry.value : ''
      }
    }
    task.option = converted
  } else if (typeof option === 'object' && option !== null) {
    task.option = option as OptionsConfig
  }
  return task
}

/** 解析单个配置文件；结构不可用时返回 null（调用方跳过并记日志） */
export function parseTaskConfigFile(raw: unknown): ParsedTaskConfigFile | null {
  if (typeof raw !== 'object' || raw === null) {
    return null
  }
  const data = raw as Record<string, unknown>
  if (typeof data.name !== 'string' || !data.name.trim()) {
    return null
  }
  const tasks: TaskConfig[] = []
  if (Array.isArray(data.task)) {
    for (const item of data.task) {
      const task = normalizeTask(item)
      if (task) {
        tasks.push(task)
      }
    }
  }
  return {
    version: 1,
    name: data.name,
    order: typeof data.order === 'number' && Number.isFinite(data.order) ? data.order : undefined,
    task: tasks
  }
}

export function createTaskConfigEntry(name: string, order: number): TaskConfigEntry {
  return {
    id: v4(),
    version: 1,
    name,
    order,
    task: []
  }
}

/**
 * 补齐并去重 `__key`。返回被修改过的配置 id，调用方只回写这些文件。
 * 跨配置唯一：复制配置时重新生成 key 依赖这里的兜底约束。
 */
export function ensureUniqueTaskKeys(entries: TaskConfigEntry[]) {
  const seen = new Set<string>()
  const changed = new Set<string>()
  for (const entry of entries) {
    for (const task of entry.task) {
      if (!task.__key || seen.has(task.__key)) {
        task.__key = v4()
        changed.add(entry.id)
      }
      seen.add(task.__key)
    }
  }
  return changed
}

/** 按名称追加任务；同名任务允许共存，各自持有独立 `__key` 与选项。 */
export function appendTaskConfigs(tasks: TaskConfig[], names: string[]) {
  let changed = false
  for (const name of names) {
    if (!name) {
      continue
    }
    tasks.push({ name, option: {}, __key: v4() })
    changed = true
  }
  return changed
}

export function sortTaskConfigEntries(entries: TaskConfigEntry[]) {
  return [...entries].sort((a, b) => a.order - b.order || a.id.localeCompare(b.id))
}

export function applyTaskConfigOrder(entries: TaskConfigEntry[], ids: string[]) {
  if (ids.length !== entries.length) {
    return null
  }
  const byId = new Map(entries.map(entry => [entry.id, entry]))
  if (ids.some(id => !byId.has(id)) || new Set(ids).size !== ids.length) {
    return null
  }
  return ids.map((id, index) => ({ ...byId.get(id)!, order: index }))
}

export type LoadedTaskConfigs = {
  entries: TaskConfigEntry[]
  /** 无法解析、被跳过的文件名 */
  failed: string[]
  /** order 缺失或重复、需要回写规范化的配置 id */
  dirty: string[]
}

export async function loadTaskConfigsFromDir(configDir: string): Promise<LoadedTaskConfigs> {
  let fileNames: string[]
  try {
    fileNames = await fs.readdir(configDir)
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
      return { entries: [], failed: [], dirty: [] }
    }
    throw err
  }

  const entries: TaskConfigEntry[] = []
  const failed: string[] = []
  const missingOrder = new Set<string>()
  for (const fileName of fileNames) {
    const id = taskConfigIdFromFileName(fileName)
    if (!id) {
      continue
    }
    try {
      const raw = JSON.parse(await fs.readFile(path.join(configDir, fileName), 'utf8'))
      const parsed = parseTaskConfigFile(raw)
      if (!parsed) {
        failed.push(fileName)
        continue
      }
      if (!Number.isFinite(parsed.order)) {
        missingOrder.add(id)
      }
      entries.push({
        id,
        version: parsed.version,
        name: parsed.name,
        order: parsed.order ?? Number.MAX_SAFE_INTEGER,
        task: parsed.task
      })
    } catch {
      failed.push(fileName)
    }
  }

  let sorted = sortTaskConfigEntries(entries)
  const duplicatedOrder = new Set(sorted.map(entry => entry.order)).size !== sorted.length
  const dirty = new Set<string>()
  if (missingOrder.size > 0 || duplicatedOrder) {
    sorted = sorted.map((entry, index) => {
      if (entry.order !== index) {
        dirty.add(entry.id)
      }
      return { ...entry, order: index }
    })
  }
  for (const id of missingOrder) {
    dirty.add(id)
  }
  return { entries: sorted, failed, dirty: [...dirty] }
}

/** 原子写入：先写 `.tmp` 再 rename，避免读到半截文件 */
export async function writeTaskConfigEntry(configDir: string, entry: TaskConfigEntry) {
  await fs.mkdir(configDir, { recursive: true })
  const target = path.join(configDir, taskConfigFileName(entry.id))
  const temp = `${target}.tmp`
  const content = JSON.stringify(
    {
      version: 1,
      name: entry.name,
      order: entry.order,
      task: entry.task
    },
    null,
    4
  )
  await fs.writeFile(temp, `${content}\n`)
  await fs.rename(temp, target)
}

export async function deleteTaskConfigEntry(configDir: string, id: string) {
  await fs.rm(path.join(configDir, taskConfigFileName(id)), { force: true })
}
