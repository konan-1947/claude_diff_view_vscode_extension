<template>
  <div class="omp-assistant">
    <TspKids :node="node" />
  </div>
</template>

<script setup lang="ts">
/** omp.assistant: the reply's text rows, inset like the Claude UI's assistant text */
import TspKids from '../TspKids.vue';
import type { TspNode } from '../doc';

defineProps<{ node: TspNode }>();
</script>

<style scoped>
.omp-assistant {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}
.omp-assistant:empty {
  display: none;
}
</style>
