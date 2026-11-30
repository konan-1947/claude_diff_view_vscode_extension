<template>
  <div class="k-box is-row omp-rewind-bar">
    <template v-for="id in node.c" :key="id">
      <div v-if="id === hintsId" class="rb-hints">
        <span class="rb-hint"><kbd class="tsp-kbd">↑</kbd><kbd class="tsp-kbd">↓</kbd><span class="rb-l">messages</span></span>
        <span class="rb-hint"><kbd class="tsp-kbd">Ctrl</kbd><kbd class="tsp-kbd">↑</kbd><kbd class="tsp-kbd">↓</kbd><span class="rb-l">steps</span></span>
        <TspNode v-for="h in otherHints" :id="h" :key="h" />
      </div>
      <TspNode v-else :id="id" />
    </template>
  </div>
</template>

<script setup lang="ts">
/**
 * omp.rewind.bar: the rewind picker's bar (/branch, Esc Esc). omp steps through every
 * step with ↑↓ and between user messages with ←→; here ↑↓ move between messages and
 * Ctrl+↑↓ through the steps (tool calls, replies), with the hints relabelled to match.
 * omp's ← / → only go to another user message, so ↓ past the last one walks omp's
 * ↓ to the end (the counter "n/N" says how far).
 */
import { computed, onBeforeUnmount, onMounted } from 'vue';
import TspNode from '../TspNode.vue';
import type { TspNode as Node } from '../doc';
import { useOmp } from '../context';
import { baseRole, plainText } from '../format';

const props = defineProps<{ node: Node }>();
const ctx = useOmp();
const kid = (id: string) => ctx.doc.get(id);
const hintsId = computed(() => props.node.c.find((id) => baseRole(kid(id)?.p.role) === 'omp.overlay.hints') ?? null);
/** omp's hint rows other than its arrow ones (filter, …) */
const otherHints = computed(() => (kid(hintsId.value ?? '')?.c ?? []).filter((id) => {
  const keys = (kid(id)?.c ?? []).flatMap((c) => (kid(c)?.k === 'kbd' ? (kid(c)?.p.keys ?? []) : []));
  return !keys.some((k: unknown) => ['up', 'down', 'left', 'right'].includes(String(k)));
}));

/** "n/N" of omp's counter */
function counter(): [number, number] | null {
  for (const id of props.node.c) {
    const m = /^(\d+)\/(\d+)$/.exec(plainText(kid(id)?.p.spans ?? kid(id)?.p.text ?? '').trim());
    if (m) return [Number(m[1]), Number(m[2])];
  }
  return null;
}
/** a user message below the picked step (omp's marker sits right above the picked one) */
function userBelow(): boolean {
  const main = kid('main');
  if (!main) return false;
  const at = main.c.findIndex((id) => baseRole(kid(id)?.p.role) === 'omp.rewind.here');
  if (at < 0) return false;
  return main.c.slice(at + 2).some((id) => baseRole(kid(id)?.p.role) === 'omp.user');
}

function onKey(e: KeyboardEvent): boolean {
  if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return false;
  if (e.altKey || e.shiftKey || e.metaKey) return false;
  const up = e.key === 'ArrowUp';
  if (e.ctrlKey) { ctx.send(up ? '\x1b[A' : '\x1b[B'); return true; }
  if (up) { ctx.send('\x1b[D'); return true; }
  if (userBelow()) { ctx.send('\x1b[C'); return true; }
  const c = counter();
  if (c && c[1] > c[0]) ctx.send('\x1b[B'.repeat(c[1] - c[0]));
  return true;
}
onMounted(() => ctx.keyHooks.add(onKey));
onBeforeUnmount(() => ctx.keyHooks.delete(onKey));
</script>

<style scoped>
.omp-rewind-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  min-width: 0;
}
.rb-hints {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
}
.rb-hint {
  display: inline-flex;
  align-items: center;
  gap: 2px;
}
.rb-l {
  margin-left: 2px;
  color: var(--cs-fg-52);
}
</style>
