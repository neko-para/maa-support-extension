import assert from 'node:assert/strict'
import test from 'node:test'

import { extractRect } from '../src/crop/utils/rect.ts'

test('四元组原样返回', () => {
  assert.deepEqual(extractRect('[100, 200, 30, 40]'), [100, 200, 30, 40])
  assert.deepEqual(extractRect('"roi": [-10, 20, 30, 40]'), [-10, 20, 30, 40])
})

test('二元组按 1×1 归一', () => {
  assert.deepEqual(extractRect('[100, 200]'), [100, 200, 1, 1])
  assert.deepEqual(extractRect('target: [0, 0]'), [0, 0, 1, 1])
  assert.deepEqual(extractRect('[-3,-4]'), [-3, -4, 1, 1])
})

test('数字个数不是 2 或 4 时返回 null', () => {
  assert.equal(extractRect(''), null)
  assert.equal(extractRect('[]'), null)
  assert.equal(extractRect('[100]'), null)
  assert.equal(extractRect('[1, 2, 3]'), null)
  assert.equal(extractRect('[1, 2, 3, 4, 5]'), null)
})
