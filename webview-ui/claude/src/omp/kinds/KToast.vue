<template>
  <Toast :visible="visible" :message="message" :variant="variant" :duration="0" class="omp-toast" @update:visible="dismiss" />
</template>

<script setup lang="ts">
/**
 * toast: the Claude UI's Toast (top centre, icon by tone, close button). omp keeps a
 * toast in its document after its ttl, so it is hidden here once the ttl is over,
 * and when a newer toast comes (one at a time, as the Claude UI shows them).
 */
import { computed, onBeforeUnmount, ref } from 'vue';
import Toast from '../../components/Toast.vue';
import type { TspNode } from '../doc';
import { plainText } from '../format';
import { latestToast } from '../toastState';

const props = defineProps<{ node: TspNode }>();
// first time each toast was seen, kept across re-renders (a toast stays in omp's document)
const store: Map<string, number> = ((window as any).__ompToastSeen ||= new Map<string, number>());
if (!store.has(props.node.id)) {
  store.set(props.node.id, Date.now());
  latestToast.value = props.node.id;
}
const left = (Number(props.node.p.ttl) || 4000) - (Date.now() - (store.get(props.node.id) || Date.now()));
const alive = ref(left > 0);
const timer = left > 0 ? setTimeout(() => { alive.value = false; }, left) : undefined;
onBeforeUnmount(() => clearTimeout(timer));

const visible = computed(() => alive.value && latestToast.value === props.node.id);
const message = computed(() => plainText(props.node.p.spans ?? props.node.p.text ?? props.node.p.label));
const variant = computed<'error' | 'warning' | 'info'>(() => {
  const t = String(props.node.p.tone || '') + ' ' + String(props.node.p.role || '');
  return /error|danger/.test(t) ? 'error' : /warn/.test(t) ? 'warning' : 'info';
});
function dismiss(): void {
  alive.value = false;
}
</script>
