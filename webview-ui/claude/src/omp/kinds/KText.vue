<template>
  <span class="k-text" :class="cls" :style="style">
    <Spans v-if="p.spans" :value="p.spans" />
    <template v-else>{{ text }}</template>
  </span>
</template>

<script setup lang="ts">
/** text / shimmer: spans or plain text; wrap none, line clamp, shimmer highlight */
import { computed } from 'vue';
import Spans from '../Spans.vue';
import type { TspNode } from '../doc';
import { plainText } from '../format';

const props = defineProps<{ node: TspNode }>();
const p = computed(() => props.node.p);
const text = computed(() => String(p.value.text ?? ''));
const shown = computed(() => (p.value.spans ? plainText(p.value.spans) : text.value));
const cls = computed(() => ({
  'is-nowrap': p.value.wrap === 'none' || !!p.value.truncate,
  // text laid out in columns with runs of spaces (omp's /mcp help) only lines up in a monospace font
  'is-aligned': /\n/.test(shown.value) && /\S {3,}\S/.test(shown.value),
  'is-clamp': p.value.lines > 0 && p.value.wrap !== 'none',
  'is-shimmer': props.node.k === 'shimmer',
}));
const style = computed(() => (p.value.lines > 0 && p.value.wrap !== 'none' ? { WebkitLineClamp: String(p.value.lines) } : {}));
</script>

<style scoped>
.k-text {
  min-width: 0;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.is-nowrap {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.is-aligned {
  font-family: var(--vscode-editor-font-family, monospace);
  font-size: calc(var(--cs-font-size) - 1px);
}
.is-clamp {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.is-shimmer {
  background: linear-gradient(90deg, var(--cs-fg-52) 0%, var(--cs-fg) 50%, var(--cs-fg-52) 100%);
  background-size: 200% 100%;
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
  animation: k-shimmer 1.6s linear infinite;
}
@keyframes k-shimmer {
  from { background-position: 100% 0; }
  to { background-position: -100% 0; }
}
@media (prefers-reduced-motion: reduce) {
  .is-shimmer { animation: none; color: var(--cs-fg-74); background: none; }
}
</style>
