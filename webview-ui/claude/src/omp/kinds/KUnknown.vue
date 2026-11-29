<template>
  <div class="k-unknown" :data-kind="node.k">
    <span v-if="label">{{ label }}</span>
    <TspKids :node="node" />
  </div>
</template>

<script setup lang="ts">
/** A kind with no component (questions, suggestions, trace, stacktrace, anything new): its text, then its children */
import { computed } from 'vue';
import TspKids from '../TspKids.vue';
import type { TspNode } from '../doc';
import { plainText } from '../format';

const props = defineProps<{ node: TspNode }>();
const label = computed(() => plainText(props.node.p.text || props.node.p.label || props.node.p.head || props.node.p.spans));
</script>

<style scoped>
.k-unknown {
  display: flex;
  flex-direction: column;
  gap: 4px;
  white-space: pre-wrap;
}
</style>
