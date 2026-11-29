<template>
  <div class="k-rule">
    <span v-if="label" class="k-rule-label"><Spans :value="label" /></span>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import Spans from '../Spans.vue';
import type { TspNode } from '../doc';

const props = defineProps<{ node: TspNode }>();
const label = computed(() => props.node.p.text || props.node.p.label);
</script>

<style scoped>
.k-rule {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 4px 0;
  font-size: 11px;
  color: var(--cs-fg-52);
}
.k-rule::before,
.k-rule::after {
  content: '';
  flex: 1;
  border-top: 1px solid var(--cs-fg-12);
}
.k-rule:not(:has(.k-rule-label))::after {
  display: none;
}
</style>
