<script setup lang="ts">
import { NText } from 'naive-ui'
import { computed, ref } from 'vue'

import { t } from '../../utils/locale'
import RoiEdit from '../components/RoiEdit.vue'
import { hostState } from '../state'
import { applyOffset, rectOffset } from '../utils/rect'

/**
 * 区域换算：基准区域 + 偏移 → 目标区域，反过来也能由目标区域推出偏移。
 *
 * 偏移的含义两边不一样，所以第三个输入框按框架切换：
 * - MaaFW 的 `roi_offset` / `target_offset` 是四个值分别相加（宽高也是加）；
 * - MAA 的 `rectMove` 是位置相对识别框、尺寸取绝对值。
 */

const isMAA = computed(() => !!hostState.value.isMAA)

const base = ref<maa.Rect>([0, 0, 0, 0])
const target = ref<maa.Rect>([0, 0, 0, 0])

const offset = computed<maa.Rect>({
  get() {
    return rectOffset(base.value, target.value, isMAA.value)
  },
  set(rect) {
    target.value = applyOffset(base.value, rect, isMAA.value)
  }
})

const offsetLabel = computed(() => (isMAA.value ? 'rectMove' : t('maa.crop.roi-calc.offset')))
const targetHint = computed(() =>
  isMAA.value ? t('maa.crop.roi-calc.hint-target-maa') : t('maa.crop.roi-calc.hint-target')
)
const offsetHint = computed(() =>
  isMAA.value ? t('maa.crop.roi-calc.hint-offset-maa') : t('maa.crop.roi-calc.hint-offset')
)
</script>

<template>
  <div class="calc-panel">
    <n-text depth="3" class="hint">{{ t('maa.crop.roi-calc.hint') }}</n-text>

    <div class="roi-grid">
      <n-text>{{ t('maa.crop.roi-calc.base') }}</n-text>
      <roi-edit v-model:value="base" from-roi hide-use></roi-edit>

      <n-text>{{ t('maa.crop.roi-calc.target') }}</n-text>
      <roi-edit v-model:value="target" from-roi></roi-edit>

      <n-text>{{ offsetLabel }}</n-text>
      <roi-edit v-model:value="offset" hide-use></roi-edit>
    </div>

    <div class="footnotes">
      <n-text depth="3" class="hint">{{ targetHint }}</n-text>
      <n-text depth="3" class="hint">{{ offsetHint }}</n-text>
    </div>
  </div>
</template>

<style scoped>
.calc-panel {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 10px 12px 12px;
}

.roi-grid {
  display: grid;
  grid-template-columns: max-content minmax(0, 1fr);
  column-gap: 8px;
  row-gap: 8px;
  align-items: center;
}

.footnotes {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.hint {
  font-size: 12px;
  line-height: 1.5;
}
</style>
