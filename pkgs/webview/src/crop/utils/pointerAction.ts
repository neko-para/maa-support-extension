import type { CropMode } from '../states/mode'

/**
 * 在画布上按下指针时要做的事。只由模式、按键与修饰键决定，不看命中位置：
 * - `tool`：当前工具（点选取色 / 框选取色 / 涂绿 / 圈选）自己处理
 * - `pan`：平移视野
 * - `new-roi`：拖拽新建 ROI
 * - `edit`：按命中位置再分为调整边角、移动 ROI、平移视野；指针模式的常规拖拽，
 *   以及工具模式下的右键拖拽都落到这里
 */
export type PressAction = 'tool' | 'pan' | 'new-roi' | 'edit'

export type PressInput = {
  mode: CropMode
  /** `PointerEvent.button`：0 左键、1 中键、2 右键 */
  button: number
  ctrlKey: boolean
  /** 是否按住空格 */
  spacePan: boolean
}

const toolModes: ReadonlySet<CropMode> = new Set<CropMode>([
  'pick-point',
  'pick-rect',
  'mask',
  'lasso'
])

export function pressAction({ mode, button, ctrlKey, spacePan }: PressInput): PressAction {
  const left = button === 0
  // 工具模式只接管左键，中键、右键仍走下面的通用规则
  if (left && toolModes.has(mode)) {
    return 'tool'
  }
  if (button === 1 || spacePan) {
    return 'pan'
  }
  if (ctrlKey) {
    // 只有指针模式下 Ctrl + 左键是临时框选；框选模式、右键等其余 Ctrl 拖拽一律平移
    return mode === 'pointer' && left ? 'new-roi' : 'pan'
  }
  return mode === 'roi' ? 'new-roi' : 'edit'
}

/**
 * 没有拖拽在进行时的光标：按「此刻按下左键会做什么」提示。
 * `edit` 返回 null，由调用方按指针压在 ROI 的哪个边角给出调整光标。
 */
export function pressCursor(action: PressAction): string | null {
  switch (action) {
    case 'pan':
      return 'grab'
    case 'tool':
    case 'new-roi':
      return 'crosshair'
    case 'edit':
      return null
  }
}
