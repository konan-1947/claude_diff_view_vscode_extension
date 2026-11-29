<template>
  <div class="k-spacer" :style="style" />
</template>

<script setup lang="ts">
import { computed } from 'vue';
import type { TspNode } from '../doc';

const props = defineProps<{ node: TspNode }>();
const style = computed(() => {
  const p = props.node.p;
  if (p.grow) return { flex: '1 1 auto' };
  return { height: p.size === 'lg' ? '14px' : p.size === 'md' ? '8px' : '4px', flex: 'none' };
});
</script>
