import assert from 'node:assert/strict'
import test from 'node:test'

import type { CropMode } from '../src/crop/states/mode.ts'
import { type PressInput, pressAction, pressCursor } from '../src/crop/utils/pointerAction.ts'

const LEFT = 0
const MIDDLE = 1
const RIGHT = 2

const allModes: CropMode[] = ['pointer', 'roi', 'pick-point', 'pick-rect', 'mask', 'lasso']
const toolModes: CropMode[] = ['pick-point', 'pick-rect', 'mask', 'lasso']

function press(mode: CropMode, button: number, mods: { ctrl?: boolean; space?: boolean } = {}) {
  return pressAction({ mode, button, ctrlKey: !!mods.ctrl, spacePan: !!mods.space })
}

test('指针模式：裸拖拽按命中位置处理，Ctrl + 左键临时新建 ROI', () => {
  assert.equal(press('pointer', LEFT), 'edit')
  assert.equal(press('pointer', LEFT, { ctrl: true }), 'new-roi')
})

test('指针模式：Ctrl + 右键拖拽平移，不新建 ROI', () => {
  // 回归：Ctrl + 右键从已有 ROI 边角拖动曾会替换掉原选区
  assert.equal(press('pointer', RIGHT, { ctrl: true }), 'pan')
  assert.equal(press('pointer', RIGHT), 'edit')
})

test('空格与中键在指针、框选模式下都是平移，空格优先于 Ctrl', () => {
  for (const mode of ['pointer', 'roi'] as const) {
    assert.equal(press(mode, MIDDLE), 'pan')
    assert.equal(press(mode, MIDDLE, { ctrl: true }), 'pan')
    assert.equal(press(mode, LEFT, { space: true }), 'pan')
    assert.equal(press(mode, LEFT, { space: true, ctrl: true }), 'pan')
  }
})

test('框选模式：裸拖拽新建 ROI，Ctrl + 任意键拖拽平移', () => {
  assert.equal(press('roi', LEFT), 'new-roi')
  assert.equal(press('roi', RIGHT), 'new-roi')
  assert.equal(press('roi', LEFT, { ctrl: true }), 'pan')
  assert.equal(press('roi', RIGHT, { ctrl: true }), 'pan')
})

test('工具模式：左键归工具，Ctrl 与空格都不抢；其余按键走通用规则', () => {
  for (const mode of toolModes) {
    assert.equal(press(mode, LEFT), 'tool', mode)
    assert.equal(press(mode, LEFT, { ctrl: true }), 'tool', mode)
    assert.equal(press(mode, LEFT, { space: true }), 'tool', mode)
    assert.equal(press(mode, MIDDLE), 'pan', mode)
    assert.equal(press(mode, RIGHT, { ctrl: true }), 'pan', mode)
    assert.equal(press(mode, RIGHT), 'edit', mode)
  }
})

test('穷举：只有「框选模式裸拖拽」与「指针模式 Ctrl + 左键」会新建 ROI', () => {
  for (const mode of allModes) {
    for (const button of [0, 1, 2, 3, 4]) {
      for (const ctrlKey of [false, true]) {
        for (const spacePan of [false, true]) {
          const input: PressInput = { mode, button, ctrlKey, spacePan }
          const expected =
            button !== MIDDLE &&
            !spacePan &&
            ((mode === 'roi' && !ctrlKey) || (mode === 'pointer' && ctrlKey && button === LEFT))
          assert.equal(pressAction(input) === 'new-roi', expected, JSON.stringify(input))
        }
      }
    }
  }
})

test('穷举：Ctrl 拖拽要么归工具、要么临时框选，其余一律平移', () => {
  for (const mode of allModes) {
    for (const button of [0, 1, 2, 3, 4]) {
      for (const spacePan of [false, true]) {
        const input: PressInput = { mode, button, ctrlKey: true, spacePan }
        assert.ok(['tool', 'new-roi', 'pan'].includes(pressAction(input)), JSON.stringify(input))
      }
    }
  }
})

test('空闲光标与按下左键的动作一致', () => {
  assert.equal(pressCursor('new-roi'), 'crosshair')
  assert.equal(pressCursor('tool'), 'crosshair')
  assert.equal(pressCursor('pan'), 'grab')
  assert.equal(pressCursor('edit'), null)

  // 指针模式按住 Ctrl 为十字；框选模式按住 Ctrl 或任意模式按住空格（工具模式除外）为抓手
  assert.equal(pressCursor(press('pointer', LEFT, { ctrl: true })), 'crosshair')
  assert.equal(pressCursor(press('roi', LEFT, { ctrl: true })), 'grab')
  assert.equal(pressCursor(press('pointer', LEFT, { space: true })), 'grab')
  assert.equal(pressCursor(press('roi', LEFT)), 'crosshair')
  assert.equal(pressCursor(press('lasso', LEFT)), 'crosshair')
  assert.equal(pressCursor(press('pointer', LEFT)), null)
})
