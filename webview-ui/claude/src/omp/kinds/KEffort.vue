<template>
  <span class="k-effort codicon codicon-dashboard" :title="'Effort: ' + String(node.p.level || '')" />
</template>

<script setup lang="ts">
/** effort: the Claude UI effort icon; omp prints the level's name next to it */
import type { TspNode } from '../doc';

defineProps<{ node: TspNode }>();
</script>

<style scoped>
.k-effort {
  font-size: 13px;
  opacity: 0.8;
}
</style>
