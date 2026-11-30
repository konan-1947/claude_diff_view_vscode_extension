<template>
  <div v-bind="rowAttrs" class="omp-usage-turn">
    <span class="ut-time">{{ time }}</span>
    <span v-if="duration" class="ut-dur">{{ duration }}</span>
    <Tooltip v-if="facts.length" side="top" :side-offset="6" :delay-duration="150">
      <span class="codicon codicon-info ut-info" tabindex="0" aria-label="Turn details" />
      <template #content>
        <div class="omp-ut-tip">
          <div v-if="stamp" class="ut-stamp">{{ stamp }}</div>
          <div v-for="(f, i) in facts" :key="i" class="ut-fact">
            <span class="ut-k">{{ f.k }}</span><span class="ut-v">{{ f.v }}</span>
          </div>
        </div>
      </template>
    </Tooltip>
  </div>
</template>

<script setup lang="ts">
/**
 * omp.usage.turn: the row under each turn ("14:35 · Δ 4m11s · in 1.1K · out 6.9K ·
 * cache 152K · ttft 2.2s · 75.8 tok/s"). The time and the duration show; the other
 * numbers are in the (i) tooltip, one per line with a label.
 */
import { computed, useAttrs } from 'vue';
import Tooltip from '../../components/Common/Tooltip.vue';
import type { TspNode } from '../doc';
import { useOmp } from '../context';
import { plainText } from '../format';

defineOptions({ inheritAttrs: false });
const props = defineProps<{ node: TspNode }>();
const ctx = useOmp();
const attrs = useAttrs();
// omp's title (the full date) goes into the tooltip, not a second native one
const rowAttrs = computed(() => { const { title: _t, ...rest } = attrs; return rest; });
const stamp = computed(() => (typeof props.node.p.title === 'string' ? props.node.p.title : ''));

/** every child's text: text spans, a rate node as "<value> <unit>" */
const parts = computed(() => {
  const out: string[] = [];
  for (const id of props.node.c) {
    const n = ctx.doc.get(id);
    if (!n) continue;
    const s = n.k === 'rate'
      ? (n.p.value != null ? `${n.p.value} ${n.p.unit || ''}`.trim() : '')
      : (n.p.spans ? plainText(n.p.spans) : String(n.p.text ?? ''));
    for (const piece of s.split('·')) { const t = piece.trim(); if (t) out.push(t); }
  }
  return out;
});
const time = computed(() => parts.value[0] ?? '');
/** omp's "Δ 4m11s": shown beside the time */
const duration = computed(() => (parts.value.find((t) => /^Δ/.test(t)) ?? '').replace(/^Δ\s*/, ''));

const LABELS: [RegExp, string][] = [
  [/^in\s+/, 'Input'],
  [/^out\s+/, 'Output'],
  [/^cache\s+/, 'Cache'],
  [/^ttft\s+/, 'First token'],
];
const facts = computed(() => parts.value.slice(1).filter((t) => !/^Δ/.test(t)).map((t) => {
  for (const [re, k] of LABELS) if (re.test(t)) return { k, v: t.replace(re, '') };
  if (/tok\/s$/.test(t)) return { k: 'Speed', v: t };
  return { k: '', v: t };
}));
</script>

<style scoped>
.omp-usage-turn {
  display: flex;
  align-items: center;
  gap: 6px;
}
.ut-info {
  font-size: 12px;
  color: var(--cs-fg-36);
  cursor: default;
  outline: none;
}
.ut-info:hover,
.ut-info:focus-visible {
  color: var(--cs-fg-74);
}
</style>

<style>
/* tooltip content is portalled out of the component */
.omp-ut-tip {
  padding: 3px 4px;
  font-size: 12px;
  line-height: 18px;
}
.omp-ut-tip .ut-stamp {
  color: var(--cursor-text-secondary, inherit);
  opacity: 0.75;
  margin-bottom: 2px;
}
.omp-ut-tip .ut-fact {
  display: flex;
  gap: 16px;
  justify-content: space-between;
}
.omp-ut-tip .ut-k {
  opacity: 0.7;
}
.omp-ut-tip .ut-v {
  font-variant-numeric: tabular-nums;
}
</style>
