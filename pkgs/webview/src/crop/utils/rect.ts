/**
 * 从任意文本里抽 ROI：`[x, y, w, h]`，或者只有两个数字的 `[x, y]`。
 *
 * 二元组按 MaaFW 自己的做法归一成 1×1：`PipelineParser::parse_rect` 对两个数字
 * 直接构造 `cv::Rect(x, y, 1, 1)`，`Actuator::rand_point` 对宽高 ≤ 2 的矩形返回
 * 中心点（`x + w / 2` 是整数除法），落点正是 `(x, y)`。所以 `[x, y]` 与
 * `[x, y, 1, 1]` 点下去是同一个像素，不存在语义偏差。
 */
export function extractRect(text: string): maa.Rect | null {
  const nums = [...text.matchAll(/-?\d+/g)].map(m => parseInt(m[0])).filter(x => !isNaN(x))
  if (nums.length === 2) {
    return [nums[0]!, nums[1]!, 1, 1]
  }
  if (nums.length !== 4) {
    return null
  }
  return nums as maa.Rect
}
