<template>
  <span class="k-kbds">
    <kbd v-for="(k, i) in node.p.keys || []" :key="i" class="tsp-kbd">{{ keyLabel(k) }}</kbd>
    <Spans v-if="node.p.label" :value="node.p.label" />
  </span>
</template>

<script setup lang="ts">
import Spans from '../Spans.vue';
import type { TspNode } from '../doc';
import { keyLabel } from '../format';

defineProps<{ node: TspNode }>();
</script>

<style scoped>
.k-kbds {
  display: inline-flex;
  align-items: center;
  gap: 2px;
}
</style>
