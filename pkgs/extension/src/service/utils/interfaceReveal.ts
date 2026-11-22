import type { Node } from 'jsonc-parser'
import * as vscode from 'vscode'

import type { AbsolutePath } from '@nekosu/maa-pipeline-manager'
import type { InterfaceRevealOption } from '@nekosu/maa-types'

import { logger } from '../../utils/logger'
import { convertRange } from '../language/utils'
import { interfaceService } from '../registry'

/** 把 interface 中的声明/引用定位到源码位置；控制面板与任务配置面板共用 */
export async function revealInterface(dest?: InterfaceRevealOption) {
  const bundle = interfaceService.interfaceBundle
  if (!bundle) {
    return
  }

  let loc:
    | {
        file: AbsolutePath
        location: Node
      }
    | undefined = undefined

  switch (dest?.type) {
    case 'entry':
      loc = bundle.info.refs.find(
        ref =>
          ref.type === 'interface.task_entry' && ref.target === dest.entry && ref.task === dest.task
      )
      break
    case 'controller':
      loc = bundle.info.decls.find(
        decl => decl.type === 'interface.controller' && decl.name === dest.ctrl
      )
      break
    case 'resource':
      loc = bundle.info.decls.find(
        decl => decl.type === 'interface.resource' && decl.name === dest.res
      )
      break
    case 'task':
      loc = bundle.info.decls.find(
        decl => decl.type === 'interface.task' && decl.name === dest.task
      )
      break
    case 'option':
      loc = bundle.info.decls.find(
        decl => decl.type === 'interface.option' && decl.name === dest.option
      )
      break
    case 'case':
      loc = bundle.info.decls.find(
        decl =>
          decl.type === 'interface.case' && decl.name === dest.case && decl.option === dest.option
      )
      break
    case 'input':
      loc = bundle.info.decls.find(
        decl =>
          decl.type === 'interface.input' && decl.name === dest.name && decl.option === dest.option
      )
      break
    case 'option_ref':
      loc = bundle.info.refs
        .filter(ref => ref.type === 'interface.option')
        .find(
          ref =>
            ref.trace.name === dest.trace.name &&
            ref.trace.from === dest.trace.from &&
            ref.trace.origin === dest.trace.origin
        )
      break
  }
  if (loc) {
    try {
      const doc = await vscode.workspace.openTextDocument(loc.file)
      const editor = await vscode.window.showTextDocument(doc, vscode.ViewColumn.Active)
      if (editor) {
        const range = convertRange(doc, loc.location)
        editor.revealRange(range)
        editor.selection = new vscode.Selection(range.start, range.end)
      }
    } catch (err) {
      logger.error(`${err}`)
    }
  } else {
    if (bundle.file) {
      const doc = await vscode.workspace.openTextDocument(bundle.file)
      await vscode.window.showTextDocument(doc, vscode.ViewColumn.Active)
    }
  }
}
