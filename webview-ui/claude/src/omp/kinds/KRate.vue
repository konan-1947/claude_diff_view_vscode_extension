<template>
  <span class="k-rate">{{ node.p.value != null ? node.p.value : '' }} {{ node.p.unit || '' }}</span>
</template>

<script setup lang="ts">
import type { TspNode } from '../doc';

defineProps<{ node: TspNode }>();
</script>

<style scoped>
.k-rate {
  font-size: 12px;
  color: var(--cs-fg-36);
  white-space: nowrap;
}
</style>
