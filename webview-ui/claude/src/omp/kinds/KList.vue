<template>
  <div class="k-list" :style="style">
    <span v-if="!node.c.length && node.p.empty" class="k-empty"><Spans :value="node.p.empty" /></span>
    <TspKids :node="node" />
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import TspKids from '../TspKids.vue';
import Spans from '../Spans.vue';
import type { TspNode } from '../doc';

const props = defineProps<{ node: TspNode }>();
const style = computed(() => (props.node.p.max?.lines ? { maxHeight: props.node.p.max.lines * 28 + 'px' } : {}));
</script>

<style scoped>
.k-list {
  display: flex;
  flex-direction: column;
  gap: var(--app-list-gap, 2px);
  overflow-y: auto;
  min-height: 0;
}
.k-list > :deep(*) {
  flex-shrink: 0;
}
.k-empty {
  padding: 6px 8px;
  color: var(--cs-fg-52);
}
</style>
