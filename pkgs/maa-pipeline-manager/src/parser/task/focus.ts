import type { Node } from 'jsonc-parser'

import { isString, parseObject } from '../utils'
import type { TaskInfo, TaskParseContext } from './task'

/** focus 的消息模板支持国际化；简写是纯字符串，完整写法是 `{ content, display, trace }` */
function pushLocale(info: TaskInfo, ctx: TaskParseContext, node: Node & { value: string }) {
  if (node.value.startsWith('$')) {
    info.refs.push({
      file: ctx.file,
      location: node,
      type: 'task.locale',
      target: node.value.substring(1)
    })
  } else if (node.value.length > 0) {
    info.refs.push({
      file: ctx.file,
      location: node,
      type: 'task.can_locale',
      target: node.value
    })
  }
}

export function parseFocus(node: Node, info: TaskInfo, ctx: TaskParseContext) {
  for (const [, obj] of parseObject(node)) {
    if (isString(obj)) {
      pushLocale(info, ctx, obj)
      continue
    }
    // 完整写法里只有 content 是消息模板，display / trace 是展示与遥测配置
    if (obj.type === 'object') {
      for (const [key, value] of parseObject(obj)) {
        if (key === 'content' && isString(value)) {
          pushLocale(info, ctx, value)
        }
      }
    }
  }
}
