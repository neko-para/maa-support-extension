import { computed, ref, watch } from 'vue'

import { ipc } from '../ipc'
import { Box, DragHandler, Pos, Size, Viewport } from '../utils/2d'
import {
  type CornerType,
  type EdgeType,
  detectCorner,
  detectEdge,
  edgeSide,
  resizeCursor
} from '../utils/detect'
import { keyDownAction } from '../utils/keyAction'
import { pressAction, pressCursor } from '../utils/pointerAction'
import { extractRect } from '../utils/rect'
import * as greenMaskSt from './greenMask'
import * as imageSt from './image'
import { exitMode, mode, setMode } from './mode'
import * as pickSt from './pick'
import * as settingsSt from './settings'
import * as subjectSelectSt from './subjectSelect'
import { helpShown } from './visible'

export const cursor = ref<string>('default')

/** 按住空格时左键拖拽=平移（松开恢复） */
export const spacePan = ref(false)
export const current = ref<Pos>(new Pos())
/** 指针是否在画布内；放大镜与状态栏坐标提示共用 */
export const pointerInside = ref(false)
export const currentInView = computed(() => {
  return viewport.value.fromView(current.value).round()
})
const greenMaskPointerDown = ref(false)

export const viewport = ref(new Viewport())
const viewportDrag = ref<DragHandler>(new DragHandler())

export const cropBox = ref<Box>(new Box())
export const cropBoxExpand = computed<Box>(() => {
  return cropBox.value
    .copy()
    .setOrigin(cropBox.value.origin.sub(Size.from(50, 50)))
    .setSize(cropBox.value.size.add(Size.from(100, 100)))
    .intersect(Box.from(new Pos(), imageSt.size.value))
})
export const cropBoxInView = computed({
  get() {
    return viewport.value.toView(cropBox.value)
  },
  set(b: Box) {
    cropBox.value = viewport.value.fromView(b)
  }
})
// 「未选择 ROI」的保存提示只对当时的框有效；框一变就收起，避免「保存整张图」实际只存了新框
// 撤销只对「清空那一下」有效：用户一旦框出新 ROI，旧快照就让位给最新状态
watch(cropBox, box => {
  imageSt.cancelEmptyRoiWarning()
  if (roiUndo.value && Math.abs(box.size.w) > 0 && Math.abs(box.size.h) > 0) {
    roiUndo.value = null
  }
})

/** 最近一次被清空的 ROI（Esc/清空按钮），用于单槽位撤销 */
export const roiUndo = ref<Box | null>(null)

/** 清空 ROI：非空时先存快照，模式条给出「撤销」；空框时不动既有快照 */
export function clearRoi() {
  const box = cropBox.value.copy()
  if (Math.abs(box.size.w) <= 0 || Math.abs(box.size.h) <= 0) {
    return
  }
  // watch 只在框非空时丢弃快照，所以清空后设置是安全的
  roiUndo.value = box
  cropBox.value = new Box()
}

export function undoClearRoi() {
  const snapshot = roiUndo.value
  // 先清快照再回填，watch 里才不会把刚恢复的 ROI 当成「新框选」清掉
  roiUndo.value = null
  if (snapshot) {
    cropBox.value = snapshot
  }
}

const cropBoxDrag = ref<DragHandler>(new DragHandler())
const cropBoxMoveDrag = ref<DragHandler>(new DragHandler())

const cornerDrag = ref<DragHandler>(new DragHandler())
const cornerDragTarget = ref<CornerType | EdgeType>('lt')
const cornerDragInitialBox = ref<Box>(new Box())

const selectDrag = ref<DragHandler>(new DragHandler())

/**
 * 输入控件与弹层自己处理 Esc（关闭下拉、取消输入），且不阻止冒泡。
 * 清空 ROI 无法撤销，焦点在这些控件里时不能触发，否则关个下拉就把 ROI 清掉了。
 */
function isEditableTarget(target: EventTarget | null) {
  if (!(target instanceof Element)) {
    return false
  }
  if (target instanceof HTMLElement && target.isContentEditable) {
    return true
  }
  return !!target.closest(
    'input, textarea, select, [role="listbox"], [role="combobox"], .n-base-selection, .n-base-select-menu, .n-popover'
  )
}

export function onKeyDown(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    if (mode.value !== 'pointer') {
      // 当前只有一个模式在生效，一次 Esc 只退一层
      exitMode()
    } else if (!isEditableTarget(event.target)) {
      clearRoi()
    }
    // 模式或 ROI 变了，左键拖拽的效果跟着变，光标立即刷新
    refreshIdleCursor(event.ctrlKey)
    return
  }

  if (event.key === 'Control') {
    refreshIdleCursor(true)
    return
  }

  const action = keyDownAction({
    key: event.key,
    ctrlKey: event.ctrlKey,
    metaKey: event.metaKey,
    altKey: event.altKey,
    editable: isEditableTarget(event.target)
  })
  if (action === 'space-pan') {
    // 按住空格临时平移：仅记录标志，pointerdown 里按按钮处理。先按住 Ctrl 再按空格也走这里
    spacePan.value = true
    refreshIdleCursor(event.ctrlKey)
    event.preventDefault()
    return
  }
  // 输入框/下拉里不打断打字；Ctrl/Meta 组合键归各自功能，这里只管裸键
  if (action !== 'shortcut') {
    return
  }

  switch (event.key) {
    case '?':
      helpShown.value = !helpShown.value
      return
    case 'v':
    case 'V':
      exitMode()
      break
    case 'p':
    case 'P':
      pickSt.start()
      break
    case 'r':
    case 'R':
      if (imageSt.element.value) {
        setMode('roi')
      }
      break
    case 's':
    case 'S':
      if (imageSt.element.value) {
        pickSt.startSelect()
      }
      break
    case 'm':
    case 'M':
      if (imageSt.element.value) {
        greenMaskSt.start()
      }
      break
    case 'l':
    case 'L':
      if (imageSt.element.value) {
        settingsSt.loupeEnabled.val = !settingsSt.loupeEnabled.eff
      }
      return
    case 'e':
    case 'E':
      if (mode.value === 'mask') {
        greenMaskSt.isEraser.value = !greenMaskSt.isEraser.value
      }
      return
    case '[':
      if (mode.value === 'mask') {
        greenMaskSt.brushSize.value = Math.max(1, greenMaskSt.brushSize.value - 2)
      }
      return
    case ']':
      if (mode.value === 'mask') {
        greenMaskSt.brushSize.value = Math.min(50, greenMaskSt.brushSize.value + 2)
      }
      return
    case 'ArrowUp':
    case 'ArrowDown':
    case 'ArrowLeft':
    case 'ArrowRight': {
      // 指针模式方向键微调 ROI：1px/步，Shift 一次 10px
      if (mode.value !== 'pointer' || !imageSt.element.value) {
        return
      }
      const step = event.shiftKey ? 10 : 1
      const dx = event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0
      const dy = event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0
      const box = cropBox.value
      cropBox.value = Box.from(
        Pos.from(box.origin.x + dx, box.origin.y + dy),
        Size.from(box.size.w, box.size.h)
      )
      event.preventDefault()
      break
    }
    default:
      return
  }
  // 走到这里的是切换模式与方向键微调：左键拖拽的效果可能变了，立即刷新光标，不必等下一次 pointermove
  refreshIdleCursor(false)
}

export function onKeyUp(event: KeyboardEvent) {
  if (event.key === ' ') {
    spacePan.value = false
    refreshIdleCursor(event.ctrlKey)
  } else if (event.key === 'Control') {
    refreshIdleCursor(false)
  }
}

/**
 * 面板失焦（焦点切到编辑器或别的窗口）后，按着的空格松开时 keyup 发不到这里。
 * 失焦即视为松开，免得回来后左键拖拽一直是平移，直到再按一次空格
 */
export function onWindowBlur() {
  if (!spacePan.value) {
    return
  }
  spacePan.value = false
  refreshIdleCursor(false)
}

export function onWheel(event: WheelEvent) {
  const mp = Pos.fromEvent(event)
  current.value = mp

  const zoomIn = settingsSt.revertScale.eff ? event.deltaY < 0 : event.deltaY > 0
  viewport.value.zoom(zoomIn, mp)

  if (viewportDrag.value.state) {
    viewportDrag.value.base = viewport.value.offset.sub(viewportDrag.value.delta)
  }
}

export function onPointerDown(event: PointerEvent) {
  const mp = Pos.fromEvent(event)
  current.value = mp

  // 焦点还在侧栏输入框/下拉里时裸键会被有意忽略；点画布即视为回到画布操作，
  // 主动释放焦点，避免「点了画布但快捷键仍然没反应」
  const active = document.activeElement
  if (active instanceof HTMLElement && active !== document.body && isEditableTarget(active)) {
    active.blur()
  }

  const action = pressAction({
    mode: mode.value,
    button: event.button,
    ctrlKey: event.ctrlKey,
    spacePan: spacePan.value
  })

  if (action === 'tool' && greenMaskSt.drawing.value) {
    const pos = viewport.value.fromView(mp)
    if (greenMaskSt.tool.value === 'rect') {
      greenMaskSt.beginRect(pos.x, pos.y)
    } else {
      greenMaskSt.drawAt(pos.x, pos.y)
    }
    greenMaskPointerDown.value = true
    ;(event.target as Element).setPointerCapture(event.pointerId)
    return
  }

  if (action === 'tool' && subjectSelectSt.active.value) {
    const pos = viewport.value.fromView(mp)
    subjectSelectSt.begin(pos)
    cursor.value = 'crosshair'
    ;(event.target as Element).setPointerCapture(event.pointerId)
    return
  }

  if (action === 'tool' && pickSt.picking.value) {
    const img = imageSt.element.value
    if (img) {
      const modelPos = viewport.value.fromView(mp)
      const mx = Math.floor(modelPos.x)
      const my = Math.floor(modelPos.y)
      if (mx >= 0 && mx < img.width && my >= 0 && my < img.height) {
        const tempCanvas = document.createElement('canvas')
        tempCanvas.width = 1
        tempCanvas.height = 1
        const tempCtx = tempCanvas.getContext('2d')!
        tempCtx.imageSmoothingEnabled = false
        tempCtx.drawImage(img, mx, my, 1, 1, 0, 0, 1, 1)
        const clr = tempCtx.getImageData(0, 0, 1, 1).data
        pickSt.color.value = [clr[0]!, clr[1]!, clr[2]!]
        pickSt.addSamplePoint([mx, my])
      }
    }
    return
  }

  if (action === 'tool' && pickSt.selecting.value) {
    selectDrag.value.down(mp, mp, event, viewport.value)
    cursor.value = 'crosshair'
    return
  }

  if (action === 'pan') {
    // 中键、按住空格，以及除「指针模式 + Ctrl + 左键」外的 Ctrl 拖拽
    viewportDrag.value.down(mp, viewport.value.offset, event)
    cursor.value = 'grab'
    return
  }

  if (action === 'new-roi') {
    // 「框选 ROI」模式：任何拖拽都创建新选区，不区分图像内外
    // 指针模式下 Ctrl + 左键拖拽临时新建 ROI，松手仍留在指针模式，免去 R / V 来回切换
    cropBoxDrag.value.down(mp, mp, event, viewport.value)
    cursor.value = 'crosshair'
    return
  }

  // 以下为 edit：按命中位置分为调整边角、移动 ROI、平移视野
  const corner = detectCorner(cropBoxInView.value, mp)
  if (corner) {
    cornerDragTarget.value = corner
    cornerDragInitialBox.value = cropBox.value.copy()
    cornerDrag.value.down(mp, cropBoxInView.value[corner], event, viewport.value)
    return
  }

  const edge = detectEdge(cropBoxInView.value, mp)
  if (edge) {
    const fakePos = new Pos()
    fakePos[edgeSide[edge]] = cropBoxInView.value[edge]
    cornerDragTarget.value = edge
    cornerDragInitialBox.value = cropBox.value.copy()
    cornerDrag.value.down(mp, fakePos, event, viewport.value)
    return
  }

  if (cropBoxInView.value.contains(mp)) {
    cropBoxMoveDrag.value.down(mp, cropBoxInView.value.origin, event, viewport.value)
    cursor.value = 'grab'
    return
  }

  // 空白处拖拽 = 平移视野（新建 ROI 用 Ctrl + 左键拖拽或 R 框选模式）
  viewportDrag.value.down(mp, viewport.value.offset, event)
  cursor.value = 'grab'
}

export function onPointerMove(event: PointerEvent) {
  const mp = Pos.fromEvent(event)
  current.value = mp

  if (greenMaskSt.drawing.value && greenMaskPointerDown.value) {
    if ((event.buttons & 1) === 0) {
      if (greenMaskSt.tool.value === 'rect') {
        greenMaskSt.commitRect()
      } else {
        greenMaskSt.endStroke()
      }
      greenMaskPointerDown.value = false
      ;(event.target as Element).releasePointerCapture(event.pointerId)
      return
    }
    const pos = viewport.value.fromView(mp)
    if (greenMaskSt.tool.value === 'rect') {
      greenMaskSt.updateRect(pos.x, pos.y)
    } else {
      greenMaskSt.drawAt(pos.x, pos.y)
    }
    return
  }

  if (subjectSelectSt.active.value && subjectSelectSt.drawing.value) {
    subjectSelectSt.extend(viewport.value.fromView(mp))
    return
  }

  if (selectDrag.value.state) {
    selectDrag.value.move(mp)
    pickSt.selectBox.value = selectDrag.value.box
    return
  }

  if (viewportDrag.value.state) {
    viewportDrag.value.move(mp)
    viewport.value.offset = viewportDrag.value.current
  } else if (cropBoxDrag.value.state) {
    cropBoxDrag.value.move(mp)
    cropBox.value = cropBoxDrag.value.box
  } else if (cornerDrag.value.state) {
    cornerDrag.value.move(mp)
    const currentModel = cornerDrag.value.current
    const v = cornerDragInitialBox.value.copy()
    const dlt = currentModel.sub(v.origin)
    for (const ch of cornerDragTarget.value) {
      const cht = ch as EdgeType
      switch (cht) {
        case 'l': {
          v.origin.x = currentModel.x
          v.size.w = v.size.w - dlt.w
          break
        }
        case 't': {
          v.origin.y = currentModel.y
          v.size.h = v.size.h - dlt.h
          break
        }
        case 'r': {
          v.size.w = dlt.w
          break
        }
        case 'b': {
          v.size.h = dlt.h
          break
        }
      }
    }
    cropBox.value = v
  } else if (cropBoxMoveDrag.value.state) {
    cropBoxMoveDrag.value.move(mp)
    cropBox.value = cropBox.value.copy().setOrigin(cropBoxMoveDrag.value.current)
  } else {
    if (pickSt.picking.value && (event.buttons & 1) === 0) {
      const img = imageSt.element.value
      if (img) {
        const modelPos = viewport.value.fromView(mp)
        const mx = Math.floor(modelPos.x)
        const my = Math.floor(modelPos.y)
        if (mx >= 0 && mx < img.width && my >= 0 && my < img.height) {
          const tempCanvas = document.createElement('canvas')
          tempCanvas.width = 1
          tempCanvas.height = 1
          const tempCtx = tempCanvas.getContext('2d')!
          tempCtx.imageSmoothingEnabled = false
          tempCtx.drawImage(img, mx, my, 1, 1, 0, 0, 1, 1)
          const clr = tempCtx.getImageData(0, 0, 1, 1).data
          pickSt.color.value = [clr[0]!, clr[1]!, clr[2]!]
        }
      }
    }
    cursor.value = idleCursor(mp, event.ctrlKey)
  }
}

/**
 * 没有拖拽在进行时的光标：与 onPointerDown 用同一个 pressAction 判定「此刻按下左键会做什么」，
 * 新建 ROI 与工具为十字、平移为抓手，常规拖拽再按是否压在 ROI 边角上
 */
function idleCursor(mp: Pos, ctrlKey: boolean) {
  const action = pressAction({ mode: mode.value, button: 0, ctrlKey, spacePan: spacePan.value })
  const fixed = pressCursor(action)
  if (fixed) {
    return fixed
  }
  const corner = detectCorner(cropBoxInView.value, mp)
  const edge = detectEdge(cropBoxInView.value, mp)
  return resizeCursor[corner ?? edge ?? 'def']
}

/**
 * 按键改变了左键拖拽的效果时（按下 / 松开 Ctrl 或空格、切换模式、Esc、方向键微调）立即刷新光标，
 * 不必等下一次 pointermove；拖拽中或指针不在画布上时不动
 */
function refreshIdleCursor(ctrlKey: boolean) {
  const dragging =
    [viewportDrag, cropBoxDrag, cornerDrag, cropBoxMoveDrag, selectDrag].some(
      drag => drag.value.state
    ) ||
    greenMaskPointerDown.value ||
    subjectSelectSt.drawing.value
  if (dragging || !pointerInside.value) {
    return
  }
  cursor.value = idleCursor(current.value, ctrlKey)
}

export function onPointerUp(event: PointerEvent) {
  const mp = Pos.fromEvent(event)
  current.value = mp

  endDrag(event)
  // 松手后按收尾后的模式与此刻的修饰键恢复光标，不必等下一次 pointermove；
  // 也覆盖了拖拽途中先松开 Ctrl / 空格的顺序（那时 keyup 因拖拽中跳过了刷新）
  cursor.value = idleCursor(mp, event.ctrlKey)
}

/** 结束正在进行的拖拽；框选取色、圈选收尾时可能退回指针模式 */
function endDrag(event: PointerEvent) {
  if (greenMaskPointerDown.value) {
    if (greenMaskSt.tool.value === 'rect') {
      greenMaskSt.commitRect()
    } else {
      greenMaskSt.endStroke()
    }
    greenMaskPointerDown.value = false
    ;(event.target as Element).releasePointerCapture(event.pointerId)
    return
  }

  if (subjectSelectSt.drawing.value) {
    subjectSelectSt.finish(imageSt.size.value.w, imageSt.size.value.h)
    ;(event.target as Element).releasePointerCapture(event.pointerId)
    return
  }

  if (selectDrag.value.state) {
    selectDrag.value.up(event)

    if (pickSt.selectBox.value) {
      const img = imageSt.element.value
      if (img) {
        const imageBounds = Box.from(new Pos(), imageSt.size.value)
        const box = pickSt.selectBox.value.intersect(imageBounds)
        const w = Math.round(box.size.w)
        const h = Math.round(box.size.h)
        if (w > 0 && h > 0) {
          const tempCanvas = document.createElement('canvas')
          tempCanvas.width = w
          tempCanvas.height = h
          const tempCtx = tempCanvas.getContext('2d')!
          tempCtx.imageSmoothingEnabled = false
          tempCtx.drawImage(img, box.origin.x, box.origin.y, w, h, 0, 0, w, h)
          const imageData = tempCtx.getImageData(0, 0, w, h)
          pickSt.addSelectSamplePoints(imageData, box)
          return
        }
      }
    }
    pickSt.selecting.value = false
    pickSt.selectBox.value = null
    return
  }

  for (const drag of [viewportDrag, cropBoxDrag, cornerDrag, cropBoxMoveDrag]) {
    if (drag.value.state) {
      drag.value.up(event)
      break
    }
  }
}

export function onContextMenu(event: MouseEvent) {
  current.value = Pos.fromEvent(event)
}

export function cropCeil() {
  cropBox.value.ceil()
}

export function cropBound() {
  cropBox.value = cropBox.value.intersect(Box.from(new Pos(), imageSt.size.value))
}

/**
 * 请求用的 ROI：只做取整与图像内裁剪，不修改用户的 cropBox，
 * 识别、保存等操作只读取用户的框。
 */
export function requestRoi(): maa.Rect {
  return cropBox.value.intersect(Box.from(new Pos(), imageSt.size.value)).ceiled().flat()
}

/** 与 requestRoi 对应的 ROI EX（各边外扩 50 像素后裁到图像内） */
export function requestRoiExpand(): maa.Rect {
  return cropBoxExpand.value.ceiled().flat()
}

export function roiText() {
  return JSON.stringify(cropBox.value.ceiled().flat())
}

export function roiDisp() {
  return cropBox.value.ceiled().flat().join(', ')
}

export async function readClipboard() {
  return (await ipc.call({ command: 'readClipboard' })) as string
}

export function writeClipboard(text: string) {
  ipc.send({
    command: 'writeClipboard',
    text
  })
}

export function copyRoi() {
  writeClipboard(roiText())
}

/** 复制为 pipeline 字段形式：`"roi": [x, y, w, h]` */
export function roiFieldText() {
  return `"roi": ${roiText()}`
}

export function copyRoiField() {
  writeClipboard(roiFieldText())
}

/** 从剪贴板取 ROI 写入选区；返回是否真的写入了（`[x, y]` 按 1×1 处理） */
export async function pasteRoi() {
  const pb = await readClipboard()
  const rect = extractRect(pb)
  if (!rect) {
    return false
  }
  cropBox.value.set(Pos.from(rect[0], rect[1]), Size.from(rect[2], rect[3]))
  return true
}

export function roiExpandText() {
  return JSON.stringify(cropBoxExpand.value.ceiled().flat())
}

export function roiExpandDisp() {
  return cropBoxExpand.value.ceiled().flat().join(', ')
}

export function copyRoiExpand() {
  writeClipboard(roiExpandText())
}
