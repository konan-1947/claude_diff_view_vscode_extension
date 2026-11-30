<template>
  <div class="omp-working" :title="stopTitle" @click.stop="stop">
    <Spinner :size="16" :icon="false" :label="label" :started-at="startedAt" />
  </div>
</template>

<script setup lang="ts">
/**
 * omp.working: the Claude UI's working row (the label typed in, time, "esc to
 * interrupt"; without the Claude ✻ spinner) with omp's label and elapsed time; a click stops, as omp's Stop does.
 */
import { computed } from 'vue';
import Spinner from '../../components/Messages/WaitingIndicator.vue';
import type { TspNode } from '../doc';
import { plainText } from '../format';
import { useOmp } from '../context';

const props = defineProps<{ node: TspNode }>();
const ctx = useOmp();
const kids = computed(() => props.node.c.map((c) => ctx.doc.get(c)).filter(Boolean) as TspNode[]);
const label = computed(() => {
  const n = kids.value.find((k) => k.p.role === 'omp.working.label') || kids.value.find((k) => k.k === 'shimmer' || k.k === 'text');
  return n ? plainText(n.p.spans || n.p.text) : '';
});
const startedAt = computed(() => {
  const el = kids.value.find((k) => k.k === 'elapsed');
  return el ? Date.now() - (Number(el.p.age) || 0) : undefined;
});
const stopNode = computed(() => kids.value.find((k) => k.p.role === 'omp.working.stop'));
const stopTitle = computed(() => (stopNode.value ? plainText(stopNode.value.p.title) || 'Stop' : undefined));
function stop(e: MouseEvent): void {
  const n = stopNode.value;
  const act = n?.p.actions?.click;
  if (n && typeof act === 'string') ctx.runAction(n, act, e);
}
</script>

<style scoped>
.omp-working {
  padding: 2px 0 4px;
  cursor: pointer;
}
.omp-working :deep(.spinner) {
  padding-left: calc(var(--cs-row-inset) - 4px);
}
</style>
