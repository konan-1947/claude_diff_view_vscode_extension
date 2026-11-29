<template>
  <div v-if="heat" class="k-heat" :class="'tk-' + (node.p.token || 'accent')">
    <div class="grid" :style="{ gridTemplateColumns: (rows ? 'auto ' : '') + 'repeat(' + width + ', 10px)' }">
      <template v-if="colLabels.length">
        <span v-if="rows" class="rl" />
        <span v-for="(l, i) in colLabels" :key="'c' + i" class="cl">{{ l }}</span>
      </template>
      <template v-for="(row, r) in cells" :key="r">
        <span v-if="rows" class="rl">{{ plainText(rows[r] || '') }}</span>
        <i
          v-for="c in width"
          :key="c"
          class="cell"
          :class="{ zero: !cellValue(row, c - 1) }"
          :style="cellValue(row, c - 1) ? { opacity: String(0.25 + cellValue(row, c - 1) * 0.75) } : undefined"
          :title="tip(r, c - 1)"
        />
      </template>
    </div>
    <span v-if="node.p.summary" class="sum"><Spans :value="node.p.summary" /></span>
  </div>
  <span v-else class="k-spark" :class="'tk-' + (node.p.token || 'accent')">
    <i v-for="(s, i) in series" :key="i" :style="{ height: Math.max(1, (s.v / max) * 18) + 'px' }" :title="s.title ? plainText(s.title) : undefined" />
    <span v-if="node.p.summary" class="sum"><Spans :value="node.p.summary" /></span>
  </span>
</template>

<script setup lang="ts">
/** chart: spark (series of {value, title}) or heatmap (cells[row][col] in 0..1, column and row labels, tips) */
import { computed } from 'vue';
import Spans from '../Spans.vue';
import type { TspNode } from '../doc';
import { plainText } from '../format';

const props = defineProps<{ node: TspNode }>();
const p = computed(() => props.node.p);
const heat = computed(() => p.value.kind === 'heatmap' && Array.isArray(p.value.cells));
const cells = computed<unknown[][]>(() => (Array.isArray(p.value.cells) ? p.value.cells : []));
const rows = computed<any[] | null>(() => (Array.isArray(p.value.rows) ? p.value.rows : null));
const width = computed(() => Math.max(0, ...(p.value.cells || []).map((r: any) => (Array.isArray(r) ? r.length : 0))));
const colLabels = computed(() => {
  if (!Array.isArray(p.value.cols) || !p.value.cols.length) return [];
  const labels = new Array(width.value).fill('');
  for (const c of p.value.cols) if (c && c.at >= 0 && c.at < width.value) labels[c.at] = plainText(c.label);
  return labels;
});
const cellValue = (row: unknown, c: number) => Math.max(0, Math.min(1, Number(Array.isArray(row) ? row[c] : 0) || 0));
const tip = (r: number, c: number) => {
  const t = p.value.tips && p.value.tips[r] && p.value.tips[r][c];
  return t ? plainText(t) : undefined;
};
const series = computed(() => (p.value.series || []).slice(-60).map((s: any) => ({ v: Number(s && typeof s === 'object' ? s.value : s) || 0, title: s && s.title })));
const max = computed(() => Math.max(1e-9, ...series.value.map((s: any) => s.v)));
</script>

<style scoped>
.k-heat {
  display: flex;
  flex-direction: column;
  gap: 6px;
  overflow-x: auto;
}
.grid {
  display: grid;
  gap: 2px;
  align-items: center;
}
.cell {
  width: 10px;
  height: 10px;
  border-radius: 2px;
  background: currentColor;
}
.cell.zero {
  background: var(--cs-fg-8);
}
.rl, .cl {
  font-size: 10px;
  color: var(--cs-fg-52);
  white-space: nowrap;
  padding-right: 4px;
}
.k-spark {
  display: inline-flex;
  align-items: flex-end;
  gap: 1px;
  height: 20px;
}
.k-spark i {
  display: inline-block;
  width: 3px;
  border-radius: 1px;
  background: currentColor;
}
.sum {
  font-size: 12px;
  color: var(--cs-fg-52);
  margin-left: 6px;
}
.tk-accent { color: var(--vscode-textLink-foreground); }
.tk-success { color: var(--vscode-testing-iconPassed, #3fb950); }
.tk-warning { color: var(--vscode-editorWarning-foreground); }
.tk-error { color: var(--vscode-errorForeground); }
</style>
