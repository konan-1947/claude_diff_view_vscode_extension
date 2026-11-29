<template>
  <table class="k-table" :class="{ grows: cols.some((c) => c.grow) }">
    <tr v-if="cols.some((c) => c.head)">
      <th v-for="c in cols" :key="c.id" :class="{ grow: c.grow }">{{ plainText(c.head) }}</th>
    </tr>
    <tr
      v-for="row in node.p.rows || []"
      :key="row.id"
      :class="{ sel: node.p.selectable && node.p.selected === row.id, pick: node.p.selectable }"
      @click.stop="node.p.selectable && ctx.event({ ev: 'select', id: node.id, item: row.id })"
      @dblclick.stop="node.p.selectable && ctx.event({ ev: 'activate', id: node.id, item: row.id })"
    >
      <td v-for="c in cols" :key="c.id" :class="{ grow: c.grow }"><Spans :value="row.cells ? row.cells[c.id] : ''" /></td>
    </tr>
  </table>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import Spans from '../Spans.vue';
import type { TspNode } from '../doc';
import { plainText } from '../format';
import { useOmp } from '../context';

const props = defineProps<{ node: TspNode }>();
const ctx = useOmp();
const cols = computed<any[]>(() => props.node.p.cols || []);
</script>

<style scoped>
.k-table {
  border-collapse: collapse;
  width: 100%;
  font-size: 13px;
}
th {
  text-align: left;
  font-weight: 500;
  font-size: 12px;
  color: var(--cs-fg-52);
}
td, th {
  padding: 3px 8px;
  vertical-align: top;
}
.grow {
  width: 100%;
}
.grows td:not(.grow), .grows th:not(.grow) {
  white-space: nowrap;
}
tr.pick {
  cursor: pointer;
}
tr.pick:hover {
  background: var(--app-list-hover-background);
}
tr.sel {
  background: var(--app-list-active-background);
  color: var(--app-list-active-foreground);
}
</style>
