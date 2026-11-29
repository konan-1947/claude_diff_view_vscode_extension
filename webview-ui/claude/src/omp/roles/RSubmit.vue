<template>
  <button
    type="button"
    class="submit-button"
    :data-variant="variant"
    :disabled="variant === 'disabled'"
  >
    <span v-if="variant === 'stop'" class="codicon codicon-debug-stop stop-icon" />
    <span v-else class="codicon codicon-arrow-up-two" />
  </button>
</template>

<script setup lang="ts">
/** omp.composer.send / stop: the Claude UI round send button (stop while omp works); a click is omp's action */
import { computed } from 'vue';
import type { TspNode } from '../doc';
import { useOmp } from '../context';

const props = defineProps<{ node: TspNode }>();
const ctx = useOmp();
const variant = computed(() => {
  if (props.node.p.role === 'omp.composer.stop') return 'stop';
  // sendable: false greys the button (the composer's editor says whether its text can be sent)
  let up = ctx.doc.get(props.node.parent);
  while (up && up.p.role !== 'omp.editor') up = ctx.doc.get(up.parent);
  const line = up?.c.map((c) => ctx.doc.get(c)).find((n) => n?.p.role === 'omp.composer.line');
  const editor = line?.c.map((c) => ctx.doc.get(c)).find((n) => n?.k === 'editor');
  return editor?.p.sendable === false ? 'disabled' : 'enabled';
});
</script>

<style scoped>
/* doubled class: omp's tone (stop is tone error) must not colour the round button */
.submit-button.submit-button {
  color: var(--vscode-editor-background);
}
.submit-button {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  border: none;
  border-radius: 50%;
  cursor: pointer;
  background-color: var(--cs-fg-66);
  color: var(--vscode-editor-background);
  transition: background-color 0.2s ease, opacity 0.2s ease;
}
.submit-button .codicon {
  font-size: 12px;
}
.submit-button[data-variant='disabled'] {
  opacity: 0.4;
  cursor: not-allowed;
}
.stop-icon {
  border-radius: 1px;
}
</style>
