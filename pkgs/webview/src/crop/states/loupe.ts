import { computed } from 'vue'

import * as controlSt from './control'
import * as imageSt from './image'
import * as settingsSt from './settings'

/**
 * 放大镜：跟随光标的圆形放大视图，用于对齐 ROI 边界、看清单像素与取色。
 * 它不是画布模式（不像涂绿/框选那样独占交互），而是叠加显示，任何模式下都能用。
 */

/** 指针是否停在画布上；与状态栏坐标提示共用同一来源 */
export const pointerInside = controlSt.pointerInside

/** 是否启用放大镜（持久化到 CropSettings） */
export const enabled = computed(() => settingsSt.loupeEnabled.eff)

export function toggle() {
  settingsSt.loupeEnabled.val = !settingsSt.loupeEnabled.eff
}

/** 当前光标下的图像坐标（可能落在图像外） */
const cursorOnImage = computed(() => {
  const img = imageSt.size.value
  if (!imageSt.element.value || !img.w || !img.h) {
    return null
  }
  const pos = controlSt.viewport.value.fromView(controlSt.current.value)
  if (pos.x < 0 || pos.y < 0 || pos.x >= img.w || pos.y >= img.h) {
    return null
  }
  return pos
})

export const visible = computed(() => {
  return enabled.value && pointerInside.value && !!cursorOnImage.value
})
