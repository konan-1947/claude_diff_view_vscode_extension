<template>
  <div ref="el" class="omp-rewind-here" :class="{ drops: dropping }">
    <span class="rh-line" />
    <span class="rh-mark">
      <span class="codicon codicon-discard rh-icon" />
      <span class="rh-label">{{ label }}</span>
    </span>
    <span v-for="(n, i) in notes" :key="i" class="rh-note" :class="{ warn: i === notes.length - 1 && dropping }">
      <span v-if="i === notes.length - 1" class="codicon" :class="dropping ? 'codicon-arrow-down' : 'codicon-check'" />
      {{ n }}
    </span>
    <span class="rh-line" />
  </div>
</template>

<script setup lang="ts">
/**
 * omp.rewind.here: the rewind picker's marker in the transcript ("↶ Continue from
 * here · nothing below to drop"). Drawn as a coloured divider across the chat; the
 * turns under it that a rewind drops are dimmed (omp.css).
 */
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import { useOmp } from '../context';
import { REVEAL_EVENT } from '../useFollow';
import type { TspNode } from '../doc';

const props = defineProps<{ node: TspNode }>();
const ctx = useOmp();
const el = ref<HTMLElement>();

// the marker follows the picker's arrows: keep it in the middle of the chat
// (omp adds it anew for each pick, and may also just move it among the turns)
const place = computed(() => {
  const parent = ctx.doc.get(props.node.parent);
  return (parent?.c.indexOf(props.node.id) ?? -1) + ':' + (parent?.c.length ?? 0);
});
async function follow(): Promise<void> {
  await nextTick();
  // the transcript would otherwise pull itself back to the bottom
  el.value?.dispatchEvent(new Event(REVEAL_EVENT, { bubbles: true }));
  try { el.value?.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch { /* detached */ }
}
onMounted(follow);
watch(place, follow);
type Span = { t?: string; s?: string };
const spans = computed<Span[]>(() => (Array.isArray(props.node.p.spans) ? props.node.p.spans : []));
const label = computed(() => (spans.value.find((s) => /strong/.test(s.s ?? ''))?.t ?? 'Rewind here').trim());
/** the dim spans, each starting with omp's separator */
const notes = computed(() => spans.value
  .filter((s) => /dim/.test(s.s ?? ''))
  .map((s) => (s.t ?? '').replace(/^\s*[·•|]\s*/, '').trim())
  .filter(Boolean));
const dropping = computed(() => notes.value.some((n) => /below dropped/.test(n)));
</script>

<style scoped>
.omp-rewind-here {
  --rh: var(--vscode-textLink-foreground, var(--vscode-focusBorder));
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 10px 0;
  font-size: 12px;
  line-height: 18px;
  white-space: nowrap;
}
.rh-line {
  flex: 1 1 24px;
  min-width: 16px;
  height: 0;
  border-top: 2px solid var(--rh);
  opacity: 0.55;
}
.rh-line:first-child {
  flex: 0 0 16px;
}
.rh-mark {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 3px 10px;
  border-radius: 999px;
  background: var(--rh);
  color: var(--vscode-button-foreground, #fff);
  font-weight: 600;
  font-size: 13px;
}
.rh-icon {
  font-size: 14px;
}
.rh-note {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 8px;
  border-radius: 999px;
  border: 1px solid var(--cs-fg-16, var(--cs-fg-8));
  color: var(--cs-fg-74);
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}
.rh-note .codicon {
  font-size: 12px;
}
.rh-note.warn {
  color: var(--vscode-editorWarning-foreground, #cca700);
  border-color: currentColor;
}
</style>
