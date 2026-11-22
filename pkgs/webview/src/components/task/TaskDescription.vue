<script setup lang="ts">
import DOMPurify from 'dompurify'
import { marked } from 'marked'
import { ref, watch } from 'vue'

import { useTaskContext } from './context'

const props = withDefaults(
  defineProps<{
    text?: string
    variant?: 'default' | 'inline' | 'compact'
  }>(),
  { variant: 'default' }
)

const { interfaceLocaleVersion, resolveAsset, resolveDescription, translate } = useTaskContext()
const html = ref('')

function render(source: string) {
  const parsed = marked.parse(source, {
    async: false,
    gfm: true,
    breaks: true
  })
  return DOMPurify.sanitize(typeof parsed === 'string' ? parsed : '')
}

async function resolveImages(html: string, basePath?: string) {
  if (!resolveAsset) {
    return html
  }
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const images = Array.from(doc.querySelectorAll('img[src]'))
  await Promise.all(
    images.map(async image => {
      const src = image.getAttribute('src')
      if (!src || /^(data:|blob:)/i.test(src)) {
        return
      }
      const resolved = await resolveAsset(src, basePath)
      if (resolved) {
        image.setAttribute('src', resolved)
      } else {
        image.removeAttribute('src')
      }
    })
  )
  return DOMPurify.sanitize(doc.body.innerHTML)
}

watch(
  () => [props.text, interfaceLocaleVersion?.value] as const,
  async ([text]) => {
    html.value = ''
    if (!text) {
      return
    }
    try {
      let content = text.startsWith('$') ? await translate(text) : text
      if (content.startsWith('$')) {
        // 语言包里没有这个键，按「无 description」处理，不再回显原始 key
        return
      }
      let basePath: string | undefined
      if (resolveDescription) {
        const resolved = await resolveDescription(content)
        content = resolved.content
        basePath = resolved.basePath
      }
      const rendered = await resolveImages(render(content), basePath)
      html.value = rendered
    } catch {
      html.value = render(text)
    }
  },
  { immediate: true }
)
</script>

<template>
  <div v-if="html" class="task-description-content" :class="`is-${variant}`" v-html="html"></div>
</template>

<style scoped>
.task-description-content {
  color: var(--vscode-descriptionForeground, gray);
  font-size: 11px;
  line-height: 1.45;
  overflow-wrap: anywhere;
}

.task-description-content.is-inline {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 1;
  overflow: hidden;
}

.task-description-content.is-compact {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
}

.task-description-content :deep(p) {
  margin: 0 0 3px;
}

.task-description-content :deep(p:last-child) {
  margin-bottom: 0;
}

.task-description-content :deep(a) {
  color: var(--vscode-textLink-foreground, #3794ff);
}

.task-description-content :deep(code) {
  font-family: var(--vscode-editor-font-family, monospace);
}

.task-description-content :deep(ul),
.task-description-content :deep(ol) {
  margin: 2px 0;
  padding-left: 18px;
}

.task-description-content :deep(img) {
  display: block;
  max-width: 100%;
  height: auto;
  margin: 6px auto;
  border: 1px solid var(--vscode-editorWidget-border, transparent);
}

.task-description-content :deep(table) {
  display: block;
  max-width: 100%;
  overflow-x: auto;
  border-collapse: collapse;
}

.task-description-content :deep(th),
.task-description-content :deep(td) {
  padding: 2px 6px;
  border: 1px solid var(--vscode-editorWidget-border, transparent);
}
</style>
