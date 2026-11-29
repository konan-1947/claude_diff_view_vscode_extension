<template>
  <div class="cs-step-row omp-thinking">
    <button type="button" class="cs-step" :class="{ open }" :aria-expanded="open" @click="onToggle">
      <span class="cs-step__action">{{ live ? 'Thinking' : 'Thought' }}</span>
      <span v-if="detail" class="cs-step__details">{{ detail }}</span>
      <span class="codicon codicon-chevron-down cs-step__chevron" />
    </button>
    <div v-if="open" class="thought-text">
      <TspKids :node="node" :skip="headId" />
    </div>
  </div>
</template>

<script setup lang="ts">
/** omp.thinking*: the model's reasoning as the Claude UI's "Thought" step row; opens to the text */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import TspKids from '../TspKids.vue';
import type { TspNode } from '../doc';
import { fmtElapsed } from '../format';
import { useOmp } from '../context';

const props = defineProps<{ node: TspNode }>();
const ctx = useOmp();
const live = computed(() => props.node.p.role === 'omp.thinking.live');
const open = computed(() => !props.node.p.collapsed);
const headId = computed(() => (typeof props.node.p.head === 'string' && props.node.c.includes(props.node.p.head) ? props.node.p.head : null));

// the head row carries an elapsed node (age, then stopped)
const elapsed = computed(() => {
  const head = ctx.doc.get(headId.value);
  const el = head?.c.map((c) => ctx.doc.get(c)).find((n) => n?.k === 'elapsed');
  return el ? el.p : null;
});
const now = ref(Date.now());
const start = Date.now();
let timer: ReturnType<typeof setInterval> | undefined;
onMounted(() => { timer = setInterval(() => { now.value = Date.now(); }, 1000); });
onBeforeUnmount(() => clearInterval(timer));
const detail = computed(() => {
  const e = elapsed.value;
  if (!e) return '';
  if (e.stopped != null) return 'for ' + fmtElapsed(Number(e.stopped) || 0);
  return fmtElapsed((Number(e.age) || 0) + (now.value - start));
});

function onToggle(e: MouseEvent): void {
  e.stopPropagation();
  ctx.toggle(props.node);
}
</script>

<style scoped>
.omp-thinking .thought-text {
  margin-top: 6px;
  color: var(--cs-fg-60);
}
.omp-thinking .thought-text :deep(.markdown-content) {
  color: var(--cs-fg-60);
}
</style>
