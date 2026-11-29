<template>
  <div class="full-input-box omp-dock-panel" @mousedown="onMouseDown">
    <div class="cp-header">
      <span class="cp-title"><Spans :value="node.p.head || node.p.title || ''" /></span>
      <div class="cp-actions">
        <button type="button" tabindex="-1" class="cp-action" title="Close (esc)" @mousedown.prevent @click.stop="close">
          <span class="codicon codicon-close" />
        </button>
      </div>
    </div>
    <div class="dp-body">
      <TspKids :node="node" />
    </div>
    <div class="cp-hint">
      <span>↑/↓ to select</span>
      <span>Enter to choose</span>
      <span>Esc to close</span>
    </div>
  </div>
</template>

<script setup lang="ts">
/**
 * omp.overlay as a card in the dock (omp's inline menus such as /debug, put where the
 * composer was): the Claude UI's ListPanel — title, list rows, key hints — in the
 * input's frame. omp keeps the list and its selection (keys go to it).
 */
import '../../components/CommandPanel/panel.css';
import Spans from '../Spans.vue';
import TspKids from '../TspKids.vue';
import type { TspNode } from '../doc';
import { useOmp } from '../context';

defineProps<{ node: TspNode }>();
const ctx = useOmp();
function close(): void {
  ctx.send('\x1b');
  ctx.focusKeys();
}
function onMouseDown(e: MouseEvent): void {
  if ((e.target as HTMLElement).closest('button, a, .k-item, .tsp-act')) return;
  e.preventDefault();
  ctx.focusKeys();
}
</script>

<style scoped>
.omp-dock-panel {
  gap: 0;
  padding-top: 4px;
  padding-bottom: 6px;
  font-size: 12px;
  line-height: 16px;
}
.dp-body {
  display: flex;
  flex-direction: column;
  min-height: 0;
  padding: 4px 0;
  border-top: 1px solid var(--cs-fg-8);
}
.dp-body > :deep(.k-spacer) {
  display: none;
}
.dp-body :deep(.k-item) {
  border-radius: 4px;
  color: var(--cs-fg-74);
  font-size: 13px;
}
.dp-body :deep(.k-item.sel) {
  background: var(--cs-fg-8);
  color: var(--cs-fg);
}
</style>
