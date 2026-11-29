<template>
  <span class="omp-context">
    <TokenIndicator :percentage="percentage" :context-tooltip="tooltip" />
  </span>
</template>

<script setup lang="ts">
/** omp.composer.context: the Claude UI context ring; omp's text (used, total, auto-compact) is its tooltip */
import { computed } from 'vue';
import TokenIndicator from '../../components/TokenIndicator.vue';
import type { TspNode } from '../doc';
import { plainText } from '../format';

defineOptions({ inheritAttrs: true });
const props = defineProps<{ node: TspNode }>();
const percentage = computed(() => Math.max(0, Math.min(100, (Number(props.node.p.value) || 0) * 100)));
const tooltip = computed(() => plainText(props.node.p.title) || plainText(props.node.p.label));
</script>

<style scoped>
.omp-context {
  display: inline-flex;
  align-items: center;
  cursor: pointer;
}
</style>
