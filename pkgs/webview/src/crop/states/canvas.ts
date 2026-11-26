import {
  type ReactiveEffectRunner,
  type ShallowRef,
  effect,
  onMounted,
  onUnmounted,
  ref,
  shallowReactive,
  stop,
  watch
} from 'vue'

import { editorBackgroundColor } from '../../utils/theme'
import { Box, Pos, Size, Viewport } from '../utils/2d'
import * as autoMaskSt from './autoMask'
import * as colorPreviewSt from './colorPreview'
import * as controlSt from './control'
import * as greenMaskSt from './greenMask'
import * as imageSt from './image'
import * as loupeSt from './loupe'
import * as maskApplySt from './maskApply'
import * as pickSt from './pick'
import * as settingsSt from './settings'
import * as subjectMaskSt from './subjectMask'
import * as subjectSelectSt from './subjectSelect'

export const size = ref<Size>(Size.from(0, 0))
let dashOffset = 0

/** ROI 的视图尺寸小于这个值（屏幕像素）时按「点」画准星 */
const POINT_MARKER_THRESHOLD = 4
/** 准星臂长与中心点半径（屏幕像素），不随缩放变化 */
const POINT_MARKER_ARM = 8
const POINT_MARKER_DOT = 2.5

/** 把整张图像居中完整放进画布；小图保持原始尺寸不放大 */
export function fitViewport() {
  const img = imageSt.size.value
  const view = size.value
  const vp = controlSt.viewport.value
  if (!img.w || !img.h || !view.w || !view.h) {
    vp.reset()
    return
  }
  const scale = Math.max(img.w / view.w, img.h / view.h, 1)
  vp.scale = scale
  vp.offset = Pos.from(
    Math.round((view.w - img.w / scale) / 2),
    Math.round((view.h - img.h / scale) / 2)
  )
}

/** 原始像素大小（1:1），左上角对齐 */
export function actualSizeViewport() {
  controlSt.viewport.value.reset()
}

// 图像尺寸变化（首次载入、换了设备或缩放）时自动适应画布；
// 同尺寸的新截图保持当前视图，反复截图对比时不会跳动。
// 外部送图可能早于画布布局完成，此时等画布有了尺寸再适应。
let fitPending = false
watch(
  () => `${imageSt.size.value.w}x${imageSt.size.value.h}`,
  () => {
    if (imageSt.size.value.w <= 0) {
      return
    }
    if (size.value.w > 0 && size.value.h > 0) {
      fitViewport()
    } else {
      fitPending = true
    }
  }
)
watch(
  () => size.value.w > 0 && size.value.h > 0,
  ready => {
    if (ready && fitPending) {
      fitPending = false
      fitViewport()
    }
  }
)

export type DrawStep = (ctx: CanvasRenderingContext2D, vp: Viewport) => void

export const drawSteps = shallowReactive<DrawStep[]>([])

export function addDrawStep(step: DrawStep): () => void {
  drawSteps.push(step)
  return () => {
    const idx = drawSteps.findIndex(func => func === step)
    if (idx !== -1) {
      drawSteps.splice(idx, 1)
    }
  }
}

export function useDrawStep(step: DrawStep) {
  let release: () => void
  onMounted(() => {
    release = addDrawStep(step)
  })
  onUnmounted(() => {
    release()
  })
}

/** 取单像素颜色；1x1 临时画布可跨帧复用 */
let pixelCanvas: HTMLCanvasElement | undefined
let pixelCache:
  { img: HTMLImageElement; x: number; y: number; rgb: [number, number, number] } | undefined

function pixelAt(img: HTMLImageElement, x: number, y: number): [number, number, number] {
  if (pixelCache && pixelCache.img === img && pixelCache.x === x && pixelCache.y === y) {
    return pixelCache.rgb
  }
  pixelCanvas ??= document.createElement('canvas')
  pixelCanvas.width = 1
  pixelCanvas.height = 1
  const ctx = pixelCanvas.getContext('2d', { willReadFrequently: true })!
  ctx.imageSmoothingEnabled = false
  ctx.clearRect(0, 0, 1, 1)
  ctx.drawImage(img, x, y, 1, 1, 0, 0, 1, 1)
  const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data
  const rgb: [number, number, number] = [r!, g!, b!]
  pixelCache = { img, x, y, rgb }
  return rgb
}

function hexColor(rgb: [number, number, number]) {
  return `#${rgb.map(value => value.toString(16).padStart(2, '0').toUpperCase()).join('')}`
}

/**
 * 跟随光标的方形放大镜：放大光标附近像素、画像素网格并给出坐标与颜色读数。
 * 用正方形而不是圆形：源区域能对齐到整数像素、取奇数格数，光标所在像素正好落在
 * 正中心，网格与像素边界严格重合（圆形会裁掉四角并把边缘像素切一半）。
 */
function drawLoupe(ctx: CanvasRenderingContext2D) {
  const img = imageSt.element.value
  if (!img || !loupeSt.visible.value) {
    return
  }

  const cursor = controlSt.current.value
  const model = controlSt.viewport.value.fromView(cursor)
  const zoom = Math.max(1, settingsSt.loupeZoom.eff)
  const diameter = Math.max(48, settingsSt.loupeSize.eff)
  // 奇数格：光标像素居中；边长向上取奇数后再均分，保证每格一样大
  const cells = Math.max(3, Math.round(diameter / zoom) | 1)
  const cell = diameter / cells
  const half = diameter / 2
  const pixelX = Math.floor(model.x)
  const pixelY = Math.floor(model.y)
  const originX = pixelX - (cells - 1) / 2
  const originY = pixelY - (cells - 1) / 2

  // 默认放在光标右下；贴边时翻到另一侧，并保证整块留在画布内
  const gap = 20
  const minCenter = half + 4
  const maxX = Math.max(minCenter, size.value.w - half - 4)
  const maxY = Math.max(minCenter, size.value.h - half - 4)
  let cx = cursor.x + gap + half
  let cy = cursor.y + gap + half
  if (cx > maxX) {
    cx = cursor.x - gap - half
  }
  if (cy > maxY) {
    cy = cursor.y - gap - half
  }
  cx = Math.min(Math.max(cx, minCenter), maxX)
  cy = Math.min(Math.max(cy, minCenter), maxY)
  const x0 = cx - half
  const y0 = cy - half

  const rgb = pixelAt(img, pixelX, pixelY)

  ctx.save()

  // 镜内：背景 + 放大内容 + 网格 + 光标像素高亮
  ctx.beginPath()
  ctx.rect(x0, y0, diameter, diameter)
  ctx.save()
  ctx.clip()

  ctx.fillStyle = 'rgba(0, 0, 0, 0.72)'
  ctx.fillRect(x0, y0, diameter, diameter)

  ctx.imageSmoothingEnabled = false
  ctx.drawImage(img, originX, originY, cells, cells, x0, y0, diameter, diameter)

  if (settingsSt.loupeGrid.eff && cell >= 4) {
    ctx.strokeStyle = 'rgba(160, 160, 160, 0.35)'
    ctx.lineWidth = 1
    ctx.beginPath()
    for (let i = 1; i < cells; i += 1) {
      const line = Math.round(x0 + i * cell) + 0.5
      ctx.moveTo(line, y0)
      ctx.lineTo(line, y0 + diameter)
      const row = Math.round(y0 + i * cell) + 0.5
      ctx.moveTo(x0, row)
      ctx.lineTo(x0 + diameter, row)
    }
    ctx.stroke()
  }

  // 横竖指示线：对齐到中心像素的中心，用于比对邻行/邻列；
  // 颜色与画布上的鼠标指示线一致，不另起一套配色
  const lineX = Math.round(cx) + 0.5
  const lineY = Math.round(cy) + 0.5
  ctx.strokeStyle = settingsSt.pointerAxesStroke.eff
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(lineX, y0)
  ctx.lineTo(lineX, y0 + diameter)
  ctx.moveTo(x0, lineY)
  ctx.lineTo(x0 + diameter, lineY)
  ctx.stroke()

  // 光标像素单独描边：网格再密也能一眼定位，且位置逐像素跳动而不是随像素内偏移滑动
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.95)'
  ctx.lineWidth = 1
  ctx.strokeRect(
    Math.round(x0 + (pixelX - originX) * cell) + 0.5,
    Math.round(y0 + (pixelY - originY) * cell) + 0.5,
    cell,
    cell
  )

  ctx.restore()

  // 双色边框：深色打底 + 浅色内描边，明暗背景都看得清
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.65)'
  ctx.lineWidth = 3
  ctx.strokeRect(x0, y0, diameter, diameter)
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)'
  ctx.lineWidth = 1
  ctx.strokeRect(x0 + 1.5, y0 + 1.5, diameter - 3, diameter - 3)

  // 读数：坐标 + 像素颜色
  const label = `${pixelX}, ${pixelY}   ${hexColor(rgb)}`
  ctx.font = '11px monospace'
  const padX = 6
  const padY = 4
  const boxW = ctx.measureText(label).width + padX * 2
  const boxH = 11 + padY * 2
  let boxX = cx - boxW / 2
  let boxY = y0 + diameter + 6
  if (boxY + boxH > size.value.h - 4) {
    boxY = y0 - 6 - boxH
  }
  boxX = Math.min(Math.max(boxX, 4), Math.max(4, size.value.w - boxW - 4))
  ctx.beginPath()
  ctx.roundRect(boxX, boxY, boxW, boxH, 3)
  ctx.fillStyle = 'rgba(0, 0, 0, 0.78)'
  ctx.fill()
  ctx.fillStyle = 'rgba(255, 255, 255, 0.92)'
  ctx.textBaseline = 'middle'
  ctx.fillText(label, boxX + padX, boxY + boxH / 2 + 0.5)

  // 颜色色块：贴在文字右侧，便于和取色面板对照
  const swatch = 11
  const swatchX = boxX + boxW + 6
  if (swatchX + swatch <= size.value.w - 4) {
    ctx.fillStyle = `rgb(${rgb.join(',')})`
    ctx.fillRect(swatchX, boxY + (boxH - swatch) / 2, swatch, swatch)
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.7)'
    ctx.lineWidth = 1
    ctx.strokeRect(swatchX + 0.5, boxY + (boxH - swatch) / 2 + 0.5, swatch - 1, swatch - 1)
  }

  ctx.restore()
}

/**
 * 1×1 的 ROI 在画布上不足一个屏幕像素，按框画等于看不见。
 * 视图尺寸过小时改画十字准星（白底 + 红线 + 中心点），
 * 保证粘进来的 `[x, y]` 点能定位；把 w/h 调大就自然变回普通框。
 */
function drawPointMarker(ctx: CanvasRenderingContext2D) {
  const box = controlSt.cropBoxInView.value
  const w = Math.abs(box.size.w)
  const h = Math.abs(box.size.h)
  // 空 ROI（清空后）不画；只有两个方向都小到看不见才当点处理
  if (w <= 0 || h <= 0 || w >= POINT_MARKER_THRESHOLD || h >= POINT_MARKER_THRESHOLD) {
    return
  }

  const lt = box.lt
  const rb = box.rb
  const cx = (lt.x + rb.x) / 2
  const cy = (lt.y + rb.y) / 2
  const arm = POINT_MARKER_ARM

  ctx.save()
  ctx.beginPath()
  ctx.moveTo(cx - arm, cy)
  ctx.lineTo(cx + arm, cy)
  ctx.moveTo(cx, cy - arm)
  ctx.lineTo(cx, cy + arm)
  // 白色打底 + 红线覆盖：深浅背景上都分得清
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)'
  ctx.lineWidth = 4
  ctx.stroke()
  ctx.strokeStyle = '#f03e3e'
  ctx.lineWidth = 2
  ctx.stroke()

  ctx.beginPath()
  ctx.arc(cx, cy, POINT_MARKER_DOT, 0, Math.PI * 2)
  ctx.fillStyle = '#f03e3e'
  ctx.fill()
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)'
  ctx.lineWidth = 1
  ctx.stroke()
  ctx.restore()
}

/**
 * 把 ROI 移进视野：已经在视野内就不动，避免粘贴时画面乱跳。
 * 粘进来的坐标常常来自别处，不挪视野的话准星可能落在画布外。
 */
export function ensureRoiVisible(pad = 16) {
  const view = size.value
  const box = controlSt.cropBoxInView.value
  if (view.w <= 0 || view.h <= 0) {
    return
  }

  const lt = box.lt
  const rb = box.rb
  if (lt.x >= pad && lt.y >= pad && rb.x <= view.w - pad && rb.y <= view.h - pad) {
    return
  }

  const vp = controlSt.viewport.value
  vp.offset = vp.offset.add(
    Size.from(view.w / 2 - (lt.x + rb.x) / 2, view.h / 2 - (lt.y + rb.y) / 2)
  )
}

export function draw(ctx: CanvasRenderingContext2D) {
  ctx.reset()

  ctx.fillStyle = editorBackgroundColor.value
  ctx.fillRect(0, 0, ...size.value.flat())

  if (imageSt.element.value) {
    ctx.imageSmoothingEnabled = false
    ctx.drawImage(
      imageSt.element.value,
      0,
      0,
      ...imageSt.size.value.flat(),
      ...controlSt.viewport.value.toView(Box.from(new Pos(), imageSt.size.value)).flat()
    )

    const maskCanvas = greenMaskSt.getMaskCanvas()
    if (maskCanvas) {
      ctx.save()
      ctx.globalAlpha = 0.5
      ctx.globalCompositeOperation = 'source-over'
      ctx.drawImage(
        maskCanvas,
        0,
        0,
        ...imageSt.size.value.flat(),
        ...controlSt.viewport.value.toView(Box.from(new Pos(), imageSt.size.value)).flat()
      )
      ctx.restore()
    }

    // 矩形填充拖拽中的预览框：绿色=填绿，红色=擦除
    const rectFill = greenMaskSt.rectBox.value
    if (rectFill) {
      const box = controlSt.viewport.value.toView(rectFill.normalize())
      const erasing = greenMaskSt.isEraser.value
      ctx.save()
      ctx.fillStyle = erasing ? 'rgba(255, 80, 80, 0.35)' : 'rgba(0, 255, 0, 0.35)'
      ctx.fillRect(...box.flat())
      ctx.strokeStyle = erasing ? 'rgba(255, 80, 80, 0.9)' : 'rgba(0, 255, 0, 0.9)'
      ctx.lineWidth = 1
      ctx.setLineDash([4, 3])
      ctx.strokeRect(...box.flat())
      ctx.restore()
    }

    const regionOverlay = subjectSelectSt.regionCanvas.value
    if (regionOverlay && maskApplySt.lassoShown.value) {
      ctx.save()
      ctx.drawImage(
        regionOverlay,
        0,
        0,
        ...imageSt.size.value.flat(),
        ...controlSt.viewport.value.toView(Box.from(new Pos(), imageSt.size.value)).flat()
      )
      ctx.restore()
    }

    // 排除区红色叠加画在蓝圈选之上
    const excludeOverlay = subjectSelectSt.excludeCanvas.value
    if (excludeOverlay && maskApplySt.lassoShown.value) {
      ctx.save()
      ctx.drawImage(
        excludeOverlay,
        0,
        0,
        ...imageSt.size.value.flat(),
        ...controlSt.viewport.value.toView(Box.from(new Pos(), imageSt.size.value)).flat()
      )
      ctx.restore()
    }

    const autoPreview = autoMaskSt.previewCanvas.value
    if (autoMaskSt.enabled.value && autoPreview) {
      const [offsetX, offsetY] = autoMaskSt.previewOffset.value
      ctx.save()
      ctx.drawImage(
        autoPreview,
        0,
        0,
        autoPreview.width,
        autoPreview.height,
        ...controlSt.viewport.value
          .toView(
            Box.from(Pos.from(offsetX, offsetY), Size.from(autoPreview.width, autoPreview.height))
          )
          .flat()
      )
      ctx.restore()
    }

    const subjectPreview = subjectMaskSt.previewCanvas.value
    if (subjectMaskSt.enabled.value && subjectPreview && maskApplySt.lassoShown.value) {
      const [offsetX, offsetY] = subjectMaskSt.previewOffset.value
      ctx.save()
      ctx.drawImage(
        subjectPreview,
        0,
        0,
        subjectPreview.width,
        subjectPreview.height,
        ...controlSt.viewport.value
          .toView(
            Box.from(
              Pos.from(offsetX, offsetY),
              Size.from(subjectPreview.width, subjectPreview.height)
            )
          )
          .flat()
      )
      ctx.restore()
    }

    const preview = colorPreviewSt.previewCanvas.value
    if (colorPreviewSt.enabled.value && preview) {
      ctx.save()
      ctx.drawImage(
        preview,
        0,
        0,
        ...imageSt.size.value.flat(),
        ...controlSt.viewport.value.toView(Box.from(new Pos(), imageSt.size.value)).flat()
      )
      ctx.restore()
    }

    for (const step of drawSteps) {
      ctx.save()
      step(ctx, controlSt.viewport.value)
      ctx.restore()
    }

    if (subjectSelectSt.active.value && subjectSelectSt.points.value.length > 1) {
      const view = controlSt.viewport.value
      const first = view.toView(subjectSelectSt.points.value[0]!)
      ctx.save()
      ctx.strokeStyle = 'rgba(80, 160, 255, 0.95)'
      ctx.lineWidth = 1.5
      ctx.setLineDash([6, 4])
      ctx.beginPath()
      ctx.moveTo(first.x, first.y)
      for (const point of subjectSelectSt.points.value.slice(1)) {
        const pos = view.toView(point)
        ctx.lineTo(pos.x, pos.y)
      }
      ctx.stroke()
      ctx.restore()
    }

    if (pickSt.picking.value || pickSt.samplePoints.value.length > 0) {
      ctx.save()
      for (const point of pickSt.samplePoints.value) {
        const viewPos = controlSt.viewport.value.toView(
          Pos.from(point.pos[0] + 0.5, point.pos[1] + 0.5)
        )
        const s = Math.max(2, 1 / controlSt.viewport.value.scale)
        const x = viewPos.x - s / 2
        const y = viewPos.y - s / 2
        ctx.fillStyle = `rgb(${point.color.join(',')})`
        ctx.fillRect(x, y, s, s)
        const lum = 0.299 * point.color[0] + 0.587 * point.color[1] + 0.114 * point.color[2]
        ctx.strokeStyle = lum > 128 ? 'rgba(0,0,0,0.6)' : 'rgba(255,255,255,0.8)'
        ctx.lineWidth = 1
        ctx.strokeRect(x, y, s, s)
      }
      ctx.restore()
    }

    if (pickSt.selecting.value && pickSt.selectBox.value) {
      ctx.save()
      ctx.strokeStyle = 'red'
      ctx.lineWidth = 2
      ctx.setLineDash([4, 4])
      const box = controlSt.viewport.value.toView(pickSt.selectBox.value)
      ctx.strokeRect(...box.flat())
      ctx.restore()
    }
  }

  ctx.save()
  ctx.globalAlpha = settingsSt.selectOpacity.eff
  if (settingsSt.selectOutlineOnly.eff) {
    ctx.strokeStyle = settingsSt.selectFill.eff
    ctx.lineWidth = settingsSt.selectOutlineThickness.eff
    ctx.setLineDash([4, 4])

    dashOffset = (dashOffset + 0.2) % 8
    ctx.lineDashOffset = -dashOffset

    const box = controlSt.cropBoxInView.value
    const offset = settingsSt.selectOutlineThickness.eff % 2 === 1 ? 0.5 : 0
    ctx.strokeRect(
      Math.floor(box.origin.x) + offset,
      Math.floor(box.origin.y) + offset,
      Math.round(box.size.w),
      Math.round(box.size.h)
    )
  } else {
    ctx.fillStyle = settingsSt.selectFill.eff
    ctx.fillRect(...controlSt.cropBoxInView.value.flat())
  }
  ctx.restore()

  drawPointMarker(ctx)

  ctx.save()
  ctx.globalAlpha = settingsSt.helperAxesOpacity.eff
  const helperAxesStroke = settingsSt.helperAxesStroke.eff
  ctx.strokeStyle = helperAxesStroke
  ctx.beginPath()
  if (1 / controlSt.viewport.value.scale >= settingsSt.helperAxesThreshold.eff) {
    const pos = controlSt.viewport.value.fromView(controlSt.current.value).round()
    const radius = Math.max(0, settingsSt.helperAxesRadius.eff)
    if (settingsSt.helperAxesOverflow.eff) {
      for (let dx = -radius; dx <= radius; dx += 1) {
        const dposX = controlSt.viewport.value.toView(pos.add(Size.from(dx, 0))).x
        ctx.moveTo(dposX, 0)
        ctx.lineTo(dposX, size.value.h)
      }
      for (let dy = -radius; dy <= radius; dy += 1) {
        const dposY = controlSt.viewport.value.toView(pos.add(Size.from(0, dy))).y
        ctx.moveTo(0, dposY)
        ctx.lineTo(size.value.w, dposY)
      }
    } else {
      const scaledPos = controlSt.viewport.value.toView(pos)
      const scaledRadius = radius * (1 / controlSt.viewport.value.scale)
      const gradient = ctx.createRadialGradient(
        scaledPos.x,
        scaledPos.y,
        0,
        scaledPos.x,
        scaledPos.y,
        scaledRadius
      )
      gradient.addColorStop(0.7, helperAxesStroke)
      gradient.addColorStop(1, 'transparent')
      ctx.strokeStyle = gradient

      for (let dlt = 0; dlt <= radius; dlt += 1) {
        const len = Math.sqrt(radius * radius - dlt * dlt)

        ctx.moveTo(...controlSt.viewport.value.toView(pos.add(Size.from(-dlt, -len))).flat())
        ctx.lineTo(...controlSt.viewport.value.toView(pos.add(Size.from(-dlt, len))).flat())
        ctx.moveTo(...controlSt.viewport.value.toView(pos.add(Size.from(dlt, -len))).flat())
        ctx.lineTo(...controlSt.viewport.value.toView(pos.add(Size.from(dlt, len))).flat())
        ctx.moveTo(...controlSt.viewport.value.toView(pos.add(Size.from(-len, -dlt))).flat())
        ctx.lineTo(...controlSt.viewport.value.toView(pos.add(Size.from(len, -dlt))).flat())
        ctx.moveTo(...controlSt.viewport.value.toView(pos.add(Size.from(-len, dlt))).flat())
        ctx.lineTo(...controlSt.viewport.value.toView(pos.add(Size.from(len, dlt))).flat())
      }
    }
  }
  ctx.stroke()
  ctx.restore()

  ctx.strokeStyle = settingsSt.pointerAxesStroke.eff
  ctx.beginPath()
  ctx.moveTo(controlSt.current.value.x, 0)
  ctx.lineTo(controlSt.current.value.x, size.value.h)
  ctx.moveTo(0, controlSt.current.value.y)
  ctx.lineTo(size.value.w, controlSt.current.value.y)
  ctx.stroke()

  drawLoupe(ctx)

  const cropSize = controlSt.cropBox.value.size
  return settingsSt.selectOutlineOnly.eff && Math.abs(cropSize.w) > 0 && Math.abs(cropSize.h) > 0
}

export function setup(
  sizeEl: Readonly<ShallowRef<HTMLDivElement | null>>,
  canvasEl: Readonly<ShallowRef<HTMLCanvasElement | null>>
) {
  let resizeObs: ResizeObserver | undefined
  let drawRunner: ReactiveEffectRunner<void> | undefined
  let drawFrame: number | undefined
  let animate = false

  const requestDraw = () => {
    if (drawFrame !== undefined || document.hidden) {
      return
    }
    drawFrame = requestAnimationFrame(() => {
      drawFrame = undefined
      drawRunner?.()
      if (animate && document.hasFocus()) {
        requestDraw()
      }
    })
  }

  const onVisibilityChange = () => {
    if (document.hidden) {
      if (drawFrame !== undefined) {
        cancelAnimationFrame(drawFrame)
        drawFrame = undefined
      }
    } else {
      requestDraw()
    }
  }

  watch(
    () => canvasEl.value,
    () => {
      const ctx = canvasEl.value!.getContext('2d')!

      const resize = () => {
        const rec = sizeEl.value!.getBoundingClientRect()
        size.value.set(rec.width, rec.height)
        canvasEl.value!.width = rec.width
        canvasEl.value!.height = rec.height
        requestDraw()
      }
      resizeObs = new ResizeObserver(resize)
      resizeObs.observe(sizeEl.value!)
      resize()

      drawRunner = effect(
        () => {
          animate = draw(ctx)
        },
        {
          scheduler: requestDraw
        }
      )
      if (animate) {
        requestDraw()
      }
    },
    {
      once: true
    }
  )

  document.addEventListener('visibilitychange', onVisibilityChange)
  window.addEventListener('focus', requestDraw)

  onUnmounted(() => {
    document.removeEventListener('visibilitychange', onVisibilityChange)
    window.removeEventListener('focus', requestDraw)
    resizeObs?.disconnect()
    if (drawFrame !== undefined) {
      cancelAnimationFrame(drawFrame)
    }
    if (drawRunner) {
      stop(drawRunner)
    }
  })
}
