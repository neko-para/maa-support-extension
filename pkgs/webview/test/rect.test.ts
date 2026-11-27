import assert from 'node:assert/strict'
import test from 'node:test'

import { applyOffset, extractRect, rectOffset } from '../src/crop/utils/rect.ts'

test('四元组：括号内或整段是数字列表', () => {
  assert.deepEqual(extractRect('[100, 200, 30, 40]'), [100, 200, 30, 40])
  assert.deepEqual(extractRect('"roi": [-10, 20, 30, 40]'), [-10, 20, 30, 40])
  assert.deepEqual(extractRect('100, 200, 30, 40'), [100, 200, 30, 40])
  assert.deepEqual(extractRect('100 200 30 40'), [100, 200, 30, 40])
})

test('二元组按 1×1 归一', () => {
  assert.deepEqual(extractRect('[100, 200]'), [100, 200, 1, 1])
  assert.deepEqual(extractRect('"target": [0, 0]'), [0, 0, 1, 1])
  assert.deepEqual(extractRect('(100, 200)'), [100, 200, 1, 1])
  assert.deepEqual(extractRect('100, 200'), [100, 200, 1, 1])
  assert.deepEqual(extractRect('[-3,-4]'), [-3, -4, 1, 1])
})

test('括号里的绝对坐标只是注解，丢掉后照常解析', () => {
  assert.deepEqual(extractRect('150 (150), 46 (646), 162, 71'), [150, 46, 162, 71])
  assert.deepEqual(extractRect('150(150),46(646),162,71'), [150, 46, 162, 71])
  assert.deepEqual(extractRect('[150 (150), 46 (646), 162, 71]'), [150, 46, 162, 71])
  // 点写法不能被当成注解吃掉
  assert.deepEqual(extractRect('(100, 200)'), [100, 200, 1, 1])
})

test('带数字但不成组的文本不再误认', () => {
  assert.equal(extractRect('1920x1080'), null)
  assert.equal(extractRect('crop_20260101_120030'), null)
  assert.equal(extractRect('1.2.3.4'), null)
  assert.equal(extractRect('roi 100 200 30 40'), null)
})

test('数字个数不是 2 或 4 时返回 null', () => {
  assert.equal(extractRect(''), null)
  assert.equal(extractRect('[]'), null)
  assert.equal(extractRect('[100]'), null)
  assert.equal(extractRect('[1, 2, 3]'), null)
  assert.equal(extractRect('[1, 2, 3, 4, 5]'), null)
})

test('偏移换算：MaaFW 四值分别相减', () => {
  const base: [number, number, number, number] = [100, 200, 30, 40]
  const target: [number, number, number, number] = [130, 220, 60, 80]
  assert.deepEqual(rectOffset(base, target, false), [30, 20, 30, 40])
  assert.deepEqual(applyOffset(base, [30, 20, 30, 40], false), target)
})

test('偏移换算：MAA rectMove 位置相对、尺寸绝对', () => {
  const base: [number, number, number, number] = [100, 200, 30, 40]
  const target: [number, number, number, number] = [130, 220, 60, 80]
  assert.deepEqual(rectOffset(base, target, true), [30, 20, 60, 80])
  assert.deepEqual(applyOffset(base, [30, 20, 60, 80], true), target)
})

test('偏移换算：改偏移能还原目标区域（两种语义互逆）', () => {
  const base: [number, number, number, number] = [0, 0, 100, 50]
  for (const absoluteSize of [false, true]) {
    const target = applyOffset(base, [10, -5, 20, 30], absoluteSize)
    assert.deepEqual(rectOffset(base, target, absoluteSize), [10, -5, 20, 30])
  }
})
