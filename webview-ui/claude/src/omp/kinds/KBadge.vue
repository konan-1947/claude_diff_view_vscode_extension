<template>
  <Badge :variant="variant">{{ plainText(node.p.text || node.p.label) }}</Badge>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import Badge from '../../components/Common/Badge.vue';
import type { TspNode } from '../doc';
import { plainText } from '../format';

const props = defineProps<{ node: TspNode }>();
const variant = computed(() => {
  const t = props.node.p.tone;
  return t === 'success' ? 'success' : t === 'warning' ? 'warning' : t === 'error' ? 'danger' : t === 'accent' ? 'primary' : 'subtle';
});
</script>
