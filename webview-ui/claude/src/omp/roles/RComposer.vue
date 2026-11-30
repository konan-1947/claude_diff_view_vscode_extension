<template>
  <div class="full-input-box omp-composer" :class="[{ folded: !!node.p.folded }, mode ? 'mode-' + mode : '']" @mousedown="onMouseDown">
    <TspNode v-if="chips" :id="chips" />
    <TspNode v-if="line" :id="line" />
    <TspNode v-for="id in others" :id="id" :key="id" />
    <div class="button-area-container">
      <div class="button-row">
        <div class="controls-section">
          <TspNode v-for="id in left" :id="id" :key="id" />
        </div>
        <div class="actions-section">
          <TspNode v-for="id in right" :id="id" :key="id" />
          <TspNode v-if="context" :id="context" />
          <TspNode v-for="id in submit" :id="id" :key="id" />
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
/**
 * omp.editor: omp's composer in the Claude UI input frame (.full-input-box) with
 * ButtonArea's layout: chips and the text line on top, then one row with the model
 * and effort pickers (and omp's facts) on the left, the cost, the context ring and
 * send / stop on the right. Every part is omp's own node: a click is omp's action.
 */
import { computed } from 'vue';
import TspNode from '../TspNode.vue';
import type { TspNode as Node } from '../doc';
import { useOmp } from '../context';

const props = defineProps<{ node: Node }>();
const ctx = useOmp();

const roleOf = (id: string) => String(ctx.doc.get(id)?.p.role || '');
const childByRole = (role: string) => props.node.c.find((c) => roleOf(c) === role) ?? null;

// input mode from the role (omp.editor.bash while the prompt starts with !): only the
// frame's colour shows it, as the Claude UI's bash mode; omp's mode label is not drawn
const mode = computed(() => /^omp\.editor\.([a-z]+)/.exec(String(props.node.p.role || ''))?.[1] ?? '');
const chips = computed(() => childByRole('omp.composer.chips'));
const line = computed(() => childByRole('omp.composer.line'));
const context = computed(() => childByRole('omp.composer.context'));
const bar = computed(() => ctx.doc.get(childByRole('omp.composer.bar')));
const others = computed(() => props.node.c.filter((c) => ![chips.value, line.value, context.value, bar.value?.id].includes(c)));

const LEFT = new Set(['omp.composer.model', 'omp.composer.effort', 'omp.composer.extras']);
const SUBMIT = new Set(['omp.composer.send', 'omp.composer.stop']);
const barIds = computed(() => bar.value?.c ?? []);
const left = computed(() => barIds.value.filter((c) => LEFT.has(roleOf(c))));
const submit = computed(() => barIds.value.filter((c) => SUBMIT.has(roleOf(c))));
const right = computed(() => barIds.value.filter((c) => !LEFT.has(roleOf(c)) && !SUBMIT.has(roleOf(c))));

// a click anywhere in the frame (not on a control) types into omp's input
function onMouseDown(e: MouseEvent): void {
  if ((e.target as HTMLElement).closest('.tsp-act, button, a')) return;
  e.preventDefault();
  const editor = line.value ? ctx.doc.get(line.value)?.c.find((c) => ctx.doc.get(c)?.k === 'editor') : undefined;
  if (editor && ctx.doc.focusId.value !== editor) ctx.event({ ev: 'focus', id: editor });
  ctx.focusKeys();
}
</script>

<style scoped>
.omp-composer {
  gap: 6px;
}
.omp-composer[class*='mode-'],
.omp-composer[class*='mode-']:focus-within {
  border-color: var(--vscode-terminal-ansiYellow, #cca700) !important;
}
.omp-composer.mode-bash,
.omp-composer.mode-bash:focus-within {
  border-color: var(--vscode-terminal-ansiMagenta, #d670d6) !important;
}
.omp-composer :deep([data-role='omp.composer.mode']) {
  display: none;
}
.omp-composer :deep([data-role='omp.composer.line']) {
  min-height: 44px;
  max-height: 360px;
  overflow-y: auto;
}
.omp-composer :deep([data-role='omp.composer.line'] > .k-editor) {
  flex: 1 1 auto;
}
.folded :deep([data-role='omp.composer.line']) {
  min-height: 0;
}
.button-area-container {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.25rem;
  flex-shrink: 0;
  cursor: auto;
  width: 100%;
  user-select: none;
}
.button-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  height: 28px;
  padding-right: 2px;
  box-sizing: border-box;
  flex: 1 1 0%;
  width: 100%;
}
.controls-section {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-right: 6px;
  min-width: 0;
  height: 20px;
  max-width: 100%;
}
.controls-section > :deep([data-role='omp.composer.model']) {
  flex-shrink: 1;
  min-width: 0;
}
.controls-section > :deep([data-role='omp.composer.extras']) {
  flex: 1 1 auto;
  min-width: 0;
  gap: 8px;
}
/* omp's facts (plan mode, git, …) sit as far apart as the model and effort triggers:
   the same side padding, the same gap */
.controls-section > :deep([data-role='omp.composer.extras']) > .k-seg {
  padding: 2px 6px;
}
.actions-section {
  display: flex;
  align-items: center;
  gap: 4px;
  justify-content: flex-end;
  font-size: 12px;
  color: var(--cs-fg-60);
}
.actions-section :deep([data-role='omp.composer.usage']) {
  font-variant-numeric: tabular-nums;
  padding: 0 4px;
}
@container (max-width: 480px) {
  .actions-section :deep([data-role='omp.composer.usage']) { display: none; }
}
</style>
