<template>
  <span class="k-elapsed">{{ shown }}</span>
</template>

<script setup lang="ts">
/** elapsed: a running clock from p.age, fixed once p.stopped is set */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import type { TspNode } from '../doc';
import { fmtElapsed } from '../format';

const props = defineProps<{ node: TspNode }>();
const start = ref(Date.now() - (Number(props.node.p.age) || 0));
watch(() => props.node.p.age, (age) => { start.value = Date.now() - (Number(age) || 0); });
const now = ref(Date.now());
let timer: ReturnType<typeof setInterval> | undefined;
onMounted(() => { timer = setInterval(() => { now.value = Date.now(); }, 1000); });
onBeforeUnmount(() => clearInterval(timer));
const shown = computed(() => (props.node.p.stopped != null ? fmtElapsed(Number(props.node.p.stopped) || 0) : fmtElapsed(now.value - start.value)));
</script>

<style scoped>
.k-elapsed {
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
</style>
