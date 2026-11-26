import type { Box, Pos } from './2d'

export type CornerType = 'lt' | 'lb' | 'rt' | 'rb'
const corners: CornerType[] = ['lt', 'lb', 'rt', 'rb']

export type EdgeType = 'l' | 't' | 'r' | 'b'
const edges: EdgeType[] = ['l', 't', 'r', 'b']

export const resizeCursor: Record<CornerType | EdgeType | 'def', string> = {
  lt: 'nwse-resize',
  rb: 'nwse-resize',
  lb: 'nesw-resize',
  rt: 'nesw-resize',
  l: 'ew-resize',
  r: 'ew-resize',
  t: 'ns-resize',
  b: 'ns-resize',
  def: 'default'
}
export const edgeSide: Record<EdgeType, 'x' | 'y'> = {
  l: 'x',
  r: 'x',
  t: 'y',
  b: 'y'
}

export function detectCorner(box: Box, pos: Pos, thres = 4): CornerType | null {
  for (const corner of corners) {
    if (pos.dis(box[corner]) <= thres) {
      return corner
    }
  }
  return null
}

export function detectEdge(box: Box, pos: Pos, thres = 4): EdgeType | null {
  // 垂直距离和沿边跨度都要判：只判前者的话，与上/下边界同高的任意 x
  // 都会命中那条边，框外左右两侧也能拖出改高度的光标
  const lt = box.lt
  const rb = box.rb
  for (const edge of edges) {
    if (Math.abs(pos[edgeSide[edge]] - box[edge]) >= thres) {
      continue
    }
    const withinSpan =
      edgeSide[edge] === 'x'
        ? pos.y >= lt.y - thres && pos.y <= rb.y + thres
        : pos.x >= lt.x - thres && pos.x <= rb.x + thres
    if (withinSpan) {
      return edge
    }
  }
  return null
}
