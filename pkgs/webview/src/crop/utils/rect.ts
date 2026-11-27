/**
 * 解析剪贴板里的 ROI：`[x, y, w, h]`，或只有两个数字的 `[x, y]`。
 *
 * 只认两种写法，避免把 `1920x1080`、`crop_20260101_120030`、`1.2.3.4` 这类
 * 带数字的文本误当成 ROI：
 * - 整段就是一组数字（逗号或空白分隔），例如 `100, 200, 30, 40`；
 * - 或者括号里的一组数字，例如 `[100, 200]`、`(100, 200)`、`"target": [100, 200]`。
 *
 * 数字后面紧跟的括号是人工注解（`150 (150), 46 (646), 162, 71` 里括号内是同一个
 * 坐标在另一个坐标系下的值），解析前先丢掉。
 *
 * 二元组按 MaaFW 自己的做法归一成 1×1：`PipelineParser::parse_rect` 对两个数字
 * 直接构造 `cv::Rect(x, y, 1, 1)`，`Actuator::rand_point` 对宽高 ≤ 2 的矩形返回
 * 中心点（`x + w / 2` 是整数除法），落点正是 `(x, y)`。所以 `[x, y]` 与
 * `[x, y, 1, 1]` 点下去是同一个像素，不存在语义偏差。
 */

const NUMBER = String.raw`-?\d+`
/** 数字之间只认逗号或空白，所以 `1.2.3.4`、`1920x1080` 不会被连起来 */
const LIST = String.raw`${NUMBER}(?:\s*[,\s]\s*${NUMBER})*`
const BARE_LIST = new RegExp(String.raw`^\s*${LIST}\s*$`)
const BRACKETED_LIST = new RegExp(String.raw`[\[({]\s*(${LIST})\s*[\])}]`)

/** 括号里的绝对坐标是人工注解，先丢掉：`150 (150), 46 (646)` → `150, 46` */
function dropAnnotations(text: string) {
  return text.replace(/(\d)\s*\([^)]*\)/g, '$1')
}

/** 整段是数字列表就用整段，否则取括号里的列表 */
function pickList(text: string): string | null {
  if (BARE_LIST.test(text)) {
    return text
  }
  return BRACKETED_LIST.exec(text)?.[1] ?? null
}

export function extractRect(text: string): maa.Rect | null {
  const nums = pickList(dropAnnotations(text))?.match(/-?\d+/g)?.map(Number)
  if (!nums) {
    return null
  }
  if (nums.length === 2) {
    return [nums[0]!, nums[1]!, 1, 1]
  }
  return nums.length === 4 ? (nums as maa.Rect) : null
}

/**
 * 由基准区域和目标区域求偏移。
 *
 * `absoluteSize` 为 true 时是 MAA `rectMove` 的语义：位置相对基准、尺寸取目标自己的；
 * 否则是 MaaFW `roi_offset` / `target_offset` 的语义：四个值分别相减。
 */
export function rectOffset(base: maa.Rect, target: maa.Rect, absoluteSize: boolean): maa.Rect {
  const [bx, by, bw, bh] = base
  const [tx, ty, tw, th] = target
  return absoluteSize ? [tx - bx, ty - by, tw, th] : [tx - bx, ty - by, tw - bw, th - bh]
}

/** rectOffset 的逆运算：由基准区域和偏移还原目标区域 */
export function applyOffset(base: maa.Rect, offset: maa.Rect, absoluteSize: boolean): maa.Rect {
  const [bx, by, bw, bh] = base
  const [dx, dy, third, fourth] = offset
  return absoluteSize
    ? [bx + dx, by + dy, third, fourth]
    : [bx + dx, by + dy, bw + third, bh + fourth]
}
