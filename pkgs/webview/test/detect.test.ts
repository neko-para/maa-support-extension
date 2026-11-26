import assert from 'node:assert/strict'
import test from 'node:test'

import { Box, Pos, Size } from '../src/crop/utils/2d.ts'
import { detectCorner, detectEdge } from '../src/crop/utils/detect.ts'

// 视图里的一块 ROI：左上 (100, 100)，宽 50 高 30
function roi() {
  return Box.from(Pos.from(100, 100), Size.from(50, 30))
}

test('边命中：跨度内靠近边界', () => {
  const box = roi()
  assert.equal(detectEdge(box, Pos.from(120, 101)), 't')
  assert.equal(detectEdge(box, Pos.from(120, 129)), 'b')
  assert.equal(detectEdge(box, Pos.from(101, 120)), 'l')
  assert.equal(detectEdge(box, Pos.from(149, 120)), 'r')
})

test('边命中：与边界同高但在框左右两侧不算', () => {
  const box = roi()
  // 上边界同一水平线，x 在框外
  assert.equal(detectEdge(box, Pos.from(20, 101)), null)
  assert.equal(detectEdge(box, Pos.from(300, 101)), null)
  // 下边界同一水平线，x 在框外
  assert.equal(detectEdge(box, Pos.from(20, 129)), null)
  assert.equal(detectEdge(box, Pos.from(300, 129)), null)
  // 左/右边界同一竖直线，y 在框外
  assert.equal(detectEdge(box, Pos.from(101, 20)), null)
  assert.equal(detectEdge(box, Pos.from(101, 300)), null)
})

test('边命中：跨度两端各放宽 thres', () => {
  const box = roi()
  assert.equal(detectEdge(box, Pos.from(96, 101)), 't')
  assert.equal(detectEdge(box, Pos.from(154, 101)), 't')
  assert.equal(detectEdge(box, Pos.from(95, 101)), null)
  assert.equal(detectEdge(box, Pos.from(155, 101)), null)
})

test('边命中：垂直距离用严格小于', () => {
  const box = roi()
  // 恰好 4px，不命中；再往里 3px 才命中
  assert.equal(detectEdge(box, Pos.from(120, 104)), null)
  assert.equal(detectEdge(box, Pos.from(120, 103)), 't')
})

test('边命中：框内部中间不命中（留给移动拖拽）', () => {
  assert.equal(detectEdge(roi(), Pos.from(125, 115)), null)
})

test('边命中：负尺寸框按规范化后的边界判定', () => {
  const box = Box.from(Pos.from(150, 130), Size.from(-50, -30))
  assert.equal(box.lt.flat().join(), '100,100')
  assert.equal(detectEdge(box, Pos.from(120, 101)), 't')
  assert.equal(detectEdge(box, Pos.from(120, 129)), 'b')
  assert.equal(detectEdge(box, Pos.from(20, 101)), null)
})

test('角命中仍按距离判定', () => {
  const box = roi()
  assert.equal(detectCorner(box, Pos.from(100, 100)), 'lt')
  assert.equal(detectCorner(box, Pos.from(150, 130)), 'rb')
  assert.equal(detectCorner(box, Pos.from(150, 100)), 'rt')
  assert.equal(detectCorner(box, Pos.from(100, 130)), 'lb')
  assert.equal(detectCorner(box, Pos.from(120, 115)), null)
})
