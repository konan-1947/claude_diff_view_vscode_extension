<template>
  <!-- a centred / modal overlay: the Claude UI's command panel, in the input's frame (OmpPage) -->
  <div v-if="asPanel" class="k-overlay as-panel" :class="[p.size ? 'sz-' + p.size : '', { 'as-page': asPage }]" @mousedown="onMouseDown">
    <div class="cp-header">
      <span class="cp-title ov-title"><Spans :value="p.head || p.title || ''" /></span>
      <div class="cp-actions ov-actions">
        <TspNode v-for="id in headIds" :id="id" :key="id" force />
        <button v-if="!hasClose" type="button" tabindex="-1" class="cp-action" title="Close (esc)" @mousedown.prevent @click.stop="close">
          <span class="codicon codicon-close" />
        </button>
      </div>
    </div>
    <div ref="bodyEl" class="ov-body" :style="{ gap: GAP[p.gap] ?? '6px' }">
      <TspKids :node="node" />
    </div>
    <div v-if="hintIds.length" class="cp-hint ov-hint">
      <TspNode v-for="id in hintIds" :id="id" :key="id" force />
    </div>
  </div>
  <!-- anchored (a menu over the input): floats -->
  <div v-else class="k-overlay anchored">
    <div class="k-overlay-panel">
      <div v-if="p.head" class="k-overlay-head"><Spans :value="p.head" /></div>
      <div class="k-overlay-body" :style="{ gap: GAP[p.gap] ?? '4px' }">
        <TspKids :node="node" />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
/**
 * overlay: omp's dialogs (/usage, /context, /session, /hotkeys, /jobs, /mcp, /changelog,
 * plan review, …). The Claude UI has no modal in the middle of the chat: its commands
 * open a command panel in the input's frame (HelpPanel, StatusPanel, …). So a centred
 * overlay is drawn as one (OmpPage puts it in the dock, in place of the composer):
 * omp's head as the panel title, its action row (omp.actions) and the usage head (tabs,
 * refresh) as the header's text actions, its key hints (omp.overlay.hints) as the hint
 * row, the rest in a scrolling body. Those moved rows are skipped where they sit in the
 * tree (OmpSkipKey). An anchored overlay still floats over the input.
 */
import { computed, provide, ref } from 'vue';
import '../../components/CommandPanel/panel.css';
import TspKids from '../TspKids.vue';
import TspNode from '../TspNode.vue';
import Spans from '../Spans.vue';
import type { TspNode as Node } from '../doc';
import { GAP, baseRole } from '../format';
import { OmpSkipKey, useOmp } from '../context';

const props = defineProps<{ node: Node }>();
const ctx = useOmp();
const p = computed(() => props.node.p);
const bodyEl = ref<HTMLElement>();
const anchored = computed(() => !!p.value.anchor && typeof p.value.anchor === 'object');
const asPanel = computed(() => !anchored.value);
/** plan review takes the whole chat area (OmpPage puts it with the pages), not the input's frame */
const asPage = computed(() => baseRole(p.value.role) === 'omp.overlay.planReview');

/** descendants with these roles move: header (actions, usage head) and hint row */
const HEAD_ROLES = new Set(['omp.actions', 'omp.usage.head', 'omp.plan.dock']);
const HINT_ROLES = new Set(['omp.overlay.hints']);
function collect(roles: Set<string>): string[] {
  const out: string[] = [];
  const walk = (n: Node | undefined, depth: number) => {
    if (!n || depth > 4) return;
    for (const id of n.c) {
      const c = ctx.doc.get(id);
      if (!c || c.p.hidden) continue;
      if (roles.has(baseRole(c.p.role))) out.push(id);
      else walk(c, depth + 1);
    }
  };
  walk(props.node, 0);
  return out;
}
const headIds = computed(() => (asPanel.value ? collect(HEAD_ROLES) : []));
const hintIds = computed(() => (asPanel.value ? collect(HINT_ROLES) : []));
const moved = computed<ReadonlySet<string>>(() => new Set([...headIds.value, ...hintIds.value]));
provide(OmpSkipKey, moved);

// omp's action rows usually hold a Close button; else the header gets one (Esc)
const hasClose = computed(() => headIds.value.some((id) => {
  const walk = (n: Node | undefined): boolean => !!n && (n.p.actions?.click === 'close' || n.p.actions?.click === 'cancel' || n.c.some((c) => walk(ctx.doc.get(c))));
  return walk(ctx.doc.get(id));
}));
function close(): void {
  ctx.send('\x1b');
  ctx.focusKeys();
}
// a click in the panel (not on a control, not selecting text) keeps the keyboard with omp
function onMouseDown(e: MouseEvent): void {
  if ((e.target as HTMLElement).closest('button, a, input, textarea, .tsp-act, .k-item, .ov-body')) return;
  e.preventDefault();
  ctx.focusKeys();
}
</script>

<style scoped>
.k-overlay.as-panel {
  display: flex;
  flex-direction: column;
  min-height: 0;
  max-height: min(70vh, 600px);
  font-size: 12px;
  line-height: 16px;
  color: var(--cs-fg);
  container-type: inline-size;
}
.cp-header {
  flex: none;
}
.k-overlay.as-page {
  position: absolute;
  inset: 0;
  z-index: 6;
  max-height: none;
  box-sizing: border-box;
  padding: 8px 16px 10px;
}
.ov-title {
  font-weight: 400;
}
.ov-title :deep(.ts-strong) {
  color: var(--cs-fg);
}
.ov-actions {
  gap: 2px;
}
/* omp's buttons, tabs and texts in the header read as the panel's text actions */
.ov-actions :deep([data-role='omp.actions']),
.ov-actions :deep([data-role='omp.usage.head']) {
  display: flex;
  align-items: center;
  gap: 2px;
  flex-wrap: nowrap;
}
.ov-actions :deep(.k-spacer) {
  display: none;
}
.ov-actions :deep(.k-button),
.ov-hint :deep(.k-button) {
  height: auto;
  padding: 2px 6px;
  border: none;
  border-radius: 4px;
  background: transparent;
  color: var(--cs-fg-74);
  font-size: 12px;
  line-height: 16px;
  box-shadow: none;
}
.ov-actions :deep(.k-button:hover) {
  background: var(--cs-fg-8);
}
.ov-actions :deep(.k-button .tsp-kbd),
.ov-actions :deep(.k-button .k-key) {
  border: none;
  background: none;
  padding: 0;
  color: var(--cs-fg-36);
  font-size: 11px;
  font-family: inherit;
  opacity: 1;
}
.ov-actions :deep(.k-tabs) {
  background: none;
  padding: 0;
  gap: 2px;
}
.ov-actions :deep(.k-tab) {
  padding: 2px 6px;
  border-radius: 4px;
  color: var(--cs-fg-74);
  box-shadow: none;
}
.ov-actions :deep(.k-tab:hover) {
  background: var(--cs-fg-8);
}
.ov-actions :deep(.k-tab.on) {
  background: var(--cs-fg-8);
  color: var(--cs-fg);
  box-shadow: none;
}
.ov-actions :deep(.k-text),
.ov-actions :deep(.k-elapsed) {
  color: var(--cs-fg-36);
  white-space: nowrap;
}
.ov-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  padding: 6px 2px 4px;
  border-top: 1px solid var(--cs-fg-8);
  font-size: 13px;
  line-height: 20px;
  user-select: text;
}
.ov-body > :deep(*) {
  flex-shrink: 0;
}
/* list rows read as the panel's rows (ListPanel): a quiet selection, not the list highlight */
.ov-body :deep(.k-item) {
  border-radius: 4px;
  color: var(--cs-fg-74);
}
.ov-body :deep(.k-item.sel) {
  background: var(--cs-fg-8);
  color: var(--cs-fg);
}
/* a menu in the header (plan review's Approve options) opens down, inside the panel */
.ov-actions :deep(.k-menu-list) {
  top: calc(100% + 4px);
  bottom: auto;
  left: auto;
  right: 0;
}
.ov-actions :deep([data-role='omp.plan.dock']) {
  display: flex;
  align-items: center;
  gap: 2px;
}
.ov-actions :deep(.k-button.cursor-button-primary),
.ov-actions :deep([data-role='omp.plan.approve'] .k-button) {
  background: var(--cs-fg-14);
  color: var(--cs-fg);
}
.ov-hint {
  flex: none;
}
.ov-hint :deep(.k-box),
.ov-hint :deep([data-role='omp.overlay.hints']) {
  display: flex;
  flex-wrap: wrap;
  gap: 0 16px;
  align-items: center;
}
.ov-hint :deep(.tsp-kbd) {
  border: none;
  background: none;
  padding: 0;
  font-family: inherit;
  font-size: 12px;
  color: var(--cs-fg-52);
}
.ov-hint :deep(.k-text) {
  color: var(--cs-fg-36);
}

/* anchored: a floating menu over the input */
.k-overlay.anchored {
  position: absolute;
  z-index: 10;
  display: flex;
  left: 0;
  right: 0;
  bottom: 0;
  pointer-events: none;
}
.k-overlay-panel {
  pointer-events: auto;
  display: flex;
  flex-direction: column;
  min-width: 0;
  width: min(480px, 100%);
  max-height: 80vh;
  overflow: auto;
  padding: 4px;
  border: 1px solid var(--vscode-commandCenter-inactiveBorder, var(--vscode-widget-border));
  border-radius: 6px;
  background: var(--vscode-dropdown-background, var(--vscode-editorWidget-background));
  box-shadow: 0 0 8px 2px color-mix(in srgb, var(--vscode-widget-shadow) 30%, transparent);
}
.k-overlay-head {
  font-weight: 600;
  margin-bottom: 6px;
}
.k-overlay-body {
  display: flex;
  flex-direction: column;
  min-height: 0;
}
</style>
