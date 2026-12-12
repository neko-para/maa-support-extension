import assert from 'node:assert/strict'
import test from 'node:test'

import type { CropMode } from '../src/crop/states/mode.ts'
import { type KeyInput, keyDownAction } from '../src/crop/utils/keyAction.ts'
import { pressAction } from '../src/crop/utils/pointerAction.ts'

const LEFT = 0

function key(k: string, mods: Partial<Omit<KeyInput, 'key'>> = {}) {
  return keyDownAction({
    key: k,
    ctrlKey: !!mods.ctrlKey,
    metaKey: !!mods.metaKey,
    altKey: !!mods.altKey,
    editable: !!mods.editable
  })
}

/**
 * 按顺序回放一串按键，返回之后按下左键时的动作。
 * 修饰键标志按浏览器的规则给：按住期间的每个键盘事件都带着它，修饰键自己的 keydown 也带。
 * 空格状态的读写与 control.ts 的 onKeyDown / onKeyUp 一致：keyDownAction 判为 space-pan 即记下，松开空格即清掉。
 */
function leftPressAfter(mode: CropMode, steps: string[]) {
  const held = new Set<string>()
  let spacePan = false
  for (const step of steps) {
    const [type, k] = step.split(' ') as ['down' | 'up', string]
    const name = k === 'Space' ? ' ' : k
    if (type === 'down') {
      held.add(name)
      const action = keyDownAction({
        key: name,
        ctrlKey: held.has('Control'),
        metaKey: held.has('Meta'),
        altKey: held.has('Alt'),
        editable: false
      })
      if (action === 'space-pan') {
        spacePan = true
      }
    } else {
      held.delete(name)
      if (name === ' ') {
        spacePan = false
      }
    }
  }
  return pressAction({ mode, button: LEFT, ctrlKey: held.has('Control'), spacePan })
}

test('空格：裸按与带 Ctrl 都记为按住空格平移', () => {
  assert.equal(key(' '), 'space-pan')
  assert.equal(key(' ', { ctrlKey: true }), 'space-pan')
})

test('空格：Alt / Meta 组合与输入控件里的空格不接管', () => {
  assert.equal(key(' ', { altKey: true }), 'ignore')
  assert.equal(key(' ', { metaKey: true }), 'ignore')
  assert.equal(key(' ', { editable: true }), 'ignore')
  assert.equal(key(' ', { ctrlKey: true, editable: true }), 'ignore')
})

test('其余键：只接管裸键，组合键与输入控件里的按键不接管', () => {
  for (const k of ['v', 'R', '?', 'ArrowUp', '[']) {
    assert.equal(key(k), 'shortcut', k)
    assert.equal(key(k, { ctrlKey: true }), 'ignore', k)
    assert.equal(key(k, { metaKey: true }), 'ignore', k)
    assert.equal(key(k, { altKey: true }), 'ignore', k)
    assert.equal(key(k, { editable: true }), 'ignore', k)
  }
})

test('指针模式：先按 Ctrl 再按空格、先按空格再按 Ctrl，左键拖拽都是平移', () => {
  // 回归：先按 Ctrl 时空格被修饰键过滤挡掉，左拖成了新建 ROI，覆盖原选区
  assert.equal(leftPressAfter('pointer', ['down Control', 'down Space']), 'pan')
  assert.equal(leftPressAfter('pointer', ['down Space', 'down Control']), 'pan')
})

test('指针模式：Ctrl 与空格各松开一个后，按剩下的那个键处理', () => {
  assert.equal(leftPressAfter('pointer', ['down Control', 'down Space', 'up Space']), 'new-roi')
  assert.equal(leftPressAfter('pointer', ['down Space', 'down Control', 'up Space']), 'new-roi')
  assert.equal(leftPressAfter('pointer', ['down Control', 'down Space', 'up Control']), 'pan')
  assert.equal(leftPressAfter('pointer', ['down Space', 'down Control', 'up Control']), 'pan')
  assert.equal(
    leftPressAfter('pointer', ['down Control', 'down Space', 'up Space', 'up Control']),
    'edit'
  )
})

test('框选模式：两种按键顺序也都是平移', () => {
  assert.equal(leftPressAfter('roi', ['down Control', 'down Space']), 'pan')
  assert.equal(leftPressAfter('roi', ['down Space', 'down Control']), 'pan')
})

test('Alt + 空格不进入平移，留给系统', () => {
  assert.equal(leftPressAfter('pointer', ['down Alt', 'down Space']), 'edit')
  assert.equal(leftPressAfter('roi', ['down Alt', 'down Space']), 'new-roi')
})
