<template>
  <div ref="el" class="k-box" :class="cls" :style="box">
    <TspKids :node="node" />
  </div>
</template>

<script setup lang="ts">
/** col / row / block / scroll / status / buttons / surface: a flex box of children */
import { computed, onBeforeUnmount, onMounted, onUpdated, ref } from 'vue';
import TspKids from '../TspKids.vue';
import type { TspNode } from '../doc';
import { GAP } from '../format';

const props = defineProps<{ node: TspNode }>();
const el = ref<HTMLElement>();

const isRow = computed(() => ['row', 'status', 'buttons'].includes(props.node.k));
const cls = computed(() => [
  isRow.value ? 'is-row' : 'is-col',
  props.node.k === 'status' && 'k-status',
  props.node.k === 'buttons' && 'k-buttons',
  props.node.p.variant && 'v-' + props.node.p.variant,
]);
const box = computed(() => {
  const p = props.node.p;
  const s: Record<string, string> = {
    gap: GAP[p.gap] ?? (isRow.value ? '6px' : '4px'),
  };
  if (p.align) s.alignItems = p.align === 'start' ? 'flex-start' : p.align === 'end' ? 'flex-end' : p.align;
  if (p.justify) s.justifyContent = p.justify === 'start' ? 'flex-start' : p.justify === 'end' ? 'flex-end' : p.justify === 'between' ? 'space-between' : p.justify;
  // TSP rows stay on one line unless omp asks for wrap: true (chips, toolbars)
  if (isRow.value) s.flexWrap = p.wrap === true ? 'wrap' : 'nowrap';
  return s;
});

// status rows: when the facts do not fit, the lowest seg.priority goes first (as omp does in a narrow terminal)
let ro: ResizeObserver | undefined;
function fit(): void {
  const e = el.value;
  if (!e || props.node.k !== 'status') return;
  const segs = Array.from(e.children).filter((c): c is HTMLElement => c instanceof HTMLElement && c.dataset.priority != null);
  segs.forEach((s) => { s.style.display = ''; });
  const byLow = segs.slice().sort((a, b) => Number(a.dataset.priority) - Number(b.dataset.priority));
  for (const s of byLow) {
    if (e.scrollWidth <= e.clientWidth + 1) break;
    s.style.display = 'none';
  }
}
onMounted(() => {
  if (props.node.k !== 'status' || !el.value) return;
  ro = new ResizeObserver(fit);
  ro.observe(el.value);
  requestAnimationFrame(fit);
});
onUpdated(() => requestAnimationFrame(fit));
onBeforeUnmount(() => ro?.disconnect());
</script>

<style scoped>
.k-box {
  display: flex;
  min-width: 0;
}
.is-col {
  flex-direction: column;
}
.is-row {
  flex-direction: row;
}
.k-status {
  align-items: center;
  overflow: hidden;
  font-size: 12px;
  line-height: 20px;
  color: var(--cs-fg-60);
}
.k-buttons {
  display: inline-flex;
  align-items: center;
}
</style>
