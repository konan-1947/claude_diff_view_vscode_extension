<template>
  <div class="k-editor" :class="{ focused, empty: !text }" @click.stop="onClick">
    <template v-for="(part, i) in parts" :key="i">
      <span v-if="part.caret" class="k-caret" />
      <span v-else-if="part.cls != null" class="k-decor" :class="part.cls">{{ part.text }}</span>
      <template v-else>{{ part.text }}</template>
    </template>
    <span v-if="!text && p.placeholder && !p.ghost" class="k-ph"><Spans :value="p.placeholder" /></span>
    <span v-if="p.ghost && cursor === text.length" class="k-ghost">{{ plainText(p.ghost) }}</span>
  </div>
</template>

<script setup lang="ts">
/**
 * editor / input: omp's own text box. omp owns the text and the cursor (keys go
 * to its PTY); this draws them: the caret where omp says, decor ranges (an
 * attached image's token), the placeholder, and ghost (omp's suggestion).
 */
import { computed } from 'vue';
import Spans from '../Spans.vue';
import type { TspNode } from '../doc';
import { plainText } from '../format';
import { useOmp } from '../context';

const props = defineProps<{ node: TspNode }>();
const ctx = useOmp();
const p = computed(() => props.node.p);
const text = computed(() => String(p.value.text ?? ''));
const focused = computed(() => ctx.doc.focusId.value === props.node.id);
const cursor = computed(() => Math.max(0, Math.min(text.value.length, p.value.cursor ?? text.value.length)));

/** Nerd-font glyphs (private use area) need a font this webview does not have */
const PUA = /[\u{E000}-\u{F8FF}\u{F0000}-\u{10FFFD}]/gu;

const parts = computed(() => {
  const t = text.value;
  const cur = cursor.value;
  const decor = (Array.isArray(p.value.decor) ? p.value.decor : [])
    .filter((d: any) => d && d.to > d.from)
    .sort((a: any, b: any) => a.from - b.from);
  const cuts = new Set<number>([0, t.length]);
  if (focused.value) cuts.add(cur);
  for (const d of decor) {
    cuts.add(Math.max(0, Math.min(t.length, d.from)));
    cuts.add(Math.max(0, Math.min(t.length, d.to)));
  }
  const points = Array.from(cuts).sort((a, b) => a - b);
  const out: { text?: string; cls?: string | null; caret?: boolean }[] = [];
  for (let i = 0; i < points.length; i++) {
    if (focused.value && points[i] === cur) out.push({ caret: true });
    if (i === points.length - 1) break;
    const a = points[i];
    const b = points[i + 1];
    const d = decor.find((x: any) => x.from <= a && x.to >= b);
    if (!d) out.push({ text: t.slice(a, b), cls: null });
    else out.push({ text: t.slice(a, b).replace(PUA, ''), cls: String(d.s || '').split(/\s+/).filter(Boolean).map((x) => 'ts-' + x).join(' ') });
  }
  return out;
});

function onClick(): void {
  ctx.event({ ev: 'focus', id: props.node.id });
  ctx.focusKeys();
}
</script>

<style scoped>
.k-editor {
  min-width: 0;
  min-height: 22px;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  word-break: break-word;
  font-size: var(--cs-font-size);
  line-height: var(--cs-line-height);
  color: var(--vscode-input-foreground);
  cursor: text;
}
.k-caret {
  display: inline-block;
  width: 2px;
  height: 1.1em;
  margin: 0 -1px;
  vertical-align: text-bottom;
  background: var(--vscode-editorCursor-foreground, currentColor);
  animation: k-blink 1s steps(1) infinite;
}
/* the whole selector inside :global(): Vue drops what follows a :global(…), which
   once made this rule hide the whole page whenever the keys lost focus (a click) */
:global(.omp-page:not(:focus-within) .k-caret) {
  animation: none;
  opacity: 0;
}
@keyframes k-blink {
  50% { opacity: 0; }
}
.k-ph, .k-ghost {
  color: var(--vscode-input-placeholderForeground);
}
.k-decor {
  border-radius: 4px;
  padding: 0 2px;
  background: var(--cs-fg-8);
}
/* a range omp hides in its TUI (the ! of a bash prompt): kept, as plain text */
.k-decor.ts-hide {
  padding: 0;
  background: none;
}
</style>
