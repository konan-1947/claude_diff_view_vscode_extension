<template>
  <div class="k-kv" :class="node.p.layout ? 'l-' + node.p.layout : ''">
    <template v-for="(it, i) in node.p.items || []" :key="i">
      <span class="k"><Spans :value="it.k" /></span>
      <span class="v"><Spans :value="it.v" /></span>
    </template>
  </div>
</template>

<script setup lang="ts">
import Spans from '../Spans.vue';
import type { TspNode } from '../doc';

defineProps<{ node: TspNode }>();
</script>

<style scoped>
.k-kv {
  display: grid;
  grid-template-columns: max-content minmax(0, 1fr);
  gap: 2px 14px;
  font-size: 13px;
}
.k {
  color: var(--cs-fg-52);
}
/* a long value (a path) wraps in its column instead of widening the grid */
.v {
  min-width: 0;
  overflow-wrap: anywhere;
}
.l-inline {
  display: flex;
  flex-wrap: wrap;
  gap: 2px 14px;
}
</style>
