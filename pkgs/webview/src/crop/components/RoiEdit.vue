<script setup lang="ts">
import { NButton, NFlex, NInput, NText } from 'naive-ui'
import { computed, ref, watch } from 'vue'

import { t } from '../../utils/locale'
import * as controlSt from '../states/control'
import { Box, Pos, Size } from '../utils/2d'
import { extractRect } from '../utils/rect'

const props = defineProps<{
  value?: maa.Rect
  readonly?: boolean
  hideUse?: boolean
  /** 额外给一个「取当前 ROI」按钮，把画布上的选区填进来 */
  fromRoi?: boolean
  label?: string
}>()

const emits = defineEmits<{
  'update:value': [maa.Rect]
}>()

const cache = ref<string>('[]')
const extracted = computed(() => {
  return extractRect(cache.value)
})
watch(
  () => props.value,
  rc => {
    if (rc && JSON.stringify(rc) !== JSON.stringify(extracted.value)) {
      cache.value = JSON.stringify(rc)
    }
  },
  {
    immediate: true
  }
)
watch(extracted, rect => {
  if (rect) {
    emits('update:value', rect)
  }
})

function use() {
  if (extracted.value) {
    controlSt.cropBox.value = Box.from(
      Pos.from(extracted.value[0], extracted.value[1]),
      Size.from(extracted.value[2], extracted.value[3])
    )
  }
}

function copy() {
  controlSt.writeClipboard(JSON.stringify(props.value))
}

async function paste() {
  cache.value = await controlSt.readClipboard()
}

function useCurrentRoi() {
  cache.value = JSON.stringify(controlSt.cropBox.value.ceiled().flat())
}
</script>

<template>
  <n-flex align="center">
    <n-text v-if="label" style="min-width: 48px">{{ label }}</n-text>
    <div>
      <n-input v-model:value="cache" :readonly="readonly" size="small"></n-input>
    </div>

    <n-button @click="copy" size="small" :disabled="!extracted">
      {{ t('maa.crop.copy') }}
    </n-button>

    <n-button v-if="!readonly" @click="paste" size="small">
      {{ t('maa.crop.paste') }}
    </n-button>

    <n-button v-if="fromRoi && !readonly" @click="useCurrentRoi" size="small">
      {{ t('maa.crop.roi-calc.from-roi') }}
    </n-button>

    <n-button v-if="!hideUse" @click="use" size="small" :disabled="!extracted">
      {{ t('maa.crop.use') }}
    </n-button>
  </n-flex>
</template>
