/**
 * 画布上按下一个键时要做的事。只由按键、修饰键与焦点位置决定（Esc 与 Ctrl 本身由调用方先行处理）：
 * - `space-pan`：按住空格临时平移。Ctrl 不挡空格：先按住 Ctrl 再按空格也要记下，
 *   否则指针模式下的 Ctrl + 左键拖拽会被当成新建 ROI、覆盖原选区
 * - `shortcut`：不带 Ctrl / Meta / Alt 的裸键，交给各个单键快捷键
 * - `ignore`：焦点在输入控件里（不打断打字），或是归别处处理的组合键
 *   （VS Code 的快捷键、Alt + 空格的窗口菜单等）
 */
export type KeyAction = 'space-pan' | 'shortcut' | 'ignore'

export type KeyInput = {
  /** `KeyboardEvent.key` */
  key: string
  ctrlKey: boolean
  metaKey: boolean
  altKey: boolean
  /** 焦点是否在输入框、下拉框、弹层等自己处理按键的控件里 */
  editable: boolean
}

export function keyDownAction({ key, ctrlKey, metaKey, altKey, editable }: KeyInput): KeyAction {
  if (editable) {
    return 'ignore'
  }
  if (key === ' ') {
    return metaKey || altKey ? 'ignore' : 'space-pan'
  }
  return ctrlKey || metaKey || altKey ? 'ignore' : 'shortcut'
}
