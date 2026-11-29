<template>
  <div class="k-stats">
    <div v-for="(t, i) in node.p.items || node.p.tiles || []" :key="i" class="k-stat">
      <span class="l"><Spans :value="t.label" /></span>
      <span class="v"><Spans :value="t.value" /></span>
      <span v-if="t.sub" class="s"><Spans :value="t.sub" /></span>
    </div>
  </div>
</template>

<script setup lang="ts">
import Spans from '../Spans.vue';
import type { TspNode } from '../doc';

defineProps<{ node: TspNode }>();
</script>

<style scoped>
.k-stats {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.k-stat {
  display: flex;
  flex-direction: column;
  min-width: 96px;
  padding: 8px 12px;
  border: 1px solid var(--cs-fg-12);
  border-radius: var(--cs-radius-lg);
  background: var(--vscode-editor-background);
}
.l {
  font-size: 11px;
  color: var(--cs-fg-52);
}
.v {
  font-size: 16px;
  font-weight: 600;
  line-height: 24px;
}
.s {
  font-size: 11px;
  color: var(--cs-fg-36);
}
</style>
