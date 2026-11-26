import assert from 'node:assert/strict'
import test from 'node:test'

import { extractRect } from '../src/crop/utils/rect.ts'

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
