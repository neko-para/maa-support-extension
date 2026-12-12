import { computed } from 'vue'

import { t } from '../../utils/locale'

/**
 * 快捷键帮助的唯一数据源：顶栏「?」与工具轨「?」两处浮层共用。
 * 此前两处各维护一份，曾出现对 Ctrl + 拖拽说法相反、放大镜 L 只加进一处的漂移。
 */
export const shortcuts = computed<[key: string, desc: string][]>(() => [
  ['V / R / P / S / M', t('maa.crop.help.mode-keys')],
  [t('maa.crop.help.drag-roi'), t('maa.crop.help.move-roi')],
  ['Ctrl + ' + t('maa.crop.help.drag'), t('maa.crop.help.new-roi')],
  [t('maa.crop.help.wheel'), t('maa.crop.help.zoom')],
  [t('maa.crop.help.pan-keys'), t('maa.crop.help.pan')],
  ['←↑↓→', t('maa.crop.help.nudge')],
  ['[ / ]', t('maa.crop.help.brush-size')],
  ['E', t('maa.crop.help.eraser')],
  ['L', t('maa.crop.help.loupe')],
  ['Esc', t('maa.crop.help.esc')],
  ['Ctrl + Enter', t('maa.crop.help.run-test')],
  ['?', t('maa.crop.help.title')]
])
