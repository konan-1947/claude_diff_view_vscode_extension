<template>
  <span class="k-seg" :class="{ right: node.p.side === 'right' }" :data-priority="node.p.priority ?? undefined" :style="style">
    <OmpIcon v-if="node.p.icon" :name="node.p.icon" />
    <Spans :value="node.p.spans || node.p.text" />
  </span>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import Spans from '../Spans.vue';
import OmpIcon from '../OmpIcon.vue';
import type { TspNode } from '../doc';

const props = defineProps<{ node: TspNode }>();
const style = computed(() => {
  const w = props.node.p.min?.w;
  return w ? { minWidth: typeof w === 'number' ? w + 'px' : String(w) } : {};
});
</script>

<style scoped>
.k-seg {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  white-space: nowrap;
  flex: none;
}
.k-seg .omp-icon {
  font-size: 13px;
}
.k-seg.right {
  margin-left: auto;
}
.k-seg.right ~ .k-seg.right {
  margin-left: 0;
}
</style>
