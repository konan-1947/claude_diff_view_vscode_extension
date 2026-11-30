<template>
  <div class="k-picker" :class="['layout-' + (p.layout || 'rows'), { 'has-preview': hasPreview, fill: p.size === 'lg' }]" @mousedown="onMouseDown">
    <div class="cp-header">
      <span class="cp-title">
        <OmpIcon v-if="p.icon" :name="p.icon" class="pk-icon" />{{ titleText }}<span v-if="total" class="pk-count">{{ total }}</span>
        <span v-if="p.query != null" class="cp-subtitle pk-filter" @click.stop="ctx.focusKeys()">
          <template v-if="query">filter: {{ query.slice(0, cursor) }}<span v-if="!p.focus || p.focus === 'list'" class="pk-caret" />{{ query.slice(cursor) }}</template>
          <template v-else><span v-if="!p.focus || p.focus === 'list'" class="pk-caret" />{{ p.placeholder || 'Search ' + (p.noun || 'items') + '…' }}</template>
        </span>
        <span v-else-if="p.subtitle" class="cp-subtitle"><Spans :value="p.subtitle" /></span>
      </span>
      <div class="cp-actions">
        <button
          v-for="a in headActions"
          :key="a.id"
          type="button"
          tabindex="-1"
          :class="['cp-action', { primary: a.primary }]"
          :title="keysOf(a) ? (a.label || a.id) + ' (' + keysOf(a) + ')' : undefined"
          @mousedown.prevent
          @click.stop="act(a.id)"
        >{{ a.label || a.id }}<span v-if="keysOf(a)" class="cp-kbd">{{ keysOf(a) }}</span></button>
      </div>
    </div>

    <div v-if="scopes.length || tabs.length" class="pk-toolbar">
      <button
        v-if="scopes.length"
        ref="scopeBtn"
        type="button"
        tabindex="-1"
        class="cp-action pk-scope-btn"
        :class="{ active: scopeOpen, focus: p.focus === 'scopes' }"
        @mousedown.prevent
        @click.stop="toggleScope"
      >
        <span class="pk-scope-label">{{ plainText(scopeCur?.label) }}</span>
        <span v-if="scopeCur?.count != null" class="cp-kbd">{{ scopeCur.count }}</span>
        <span class="codicon codicon-chevron-down" />
      </button>
      <span v-if="scopes.length && tabs.length" class="pk-sep" />
      <button
        v-for="t in tabs"
        :key="t.id"
        type="button"
        tabindex="-1"
        class="cp-action"
        :class="{ active: t.id === p.tab, empty: t.count === 0 }"
        @mousedown.prevent
        @click.stop="act('tab', t.id)"
      >{{ plainText(t.label) }}<span v-if="t.count != null" class="cp-kbd">{{ t.count }}</span></button>
    </div>

    <div class="pk-body">
      <div class="pk-center">
        <div v-if="columns.some((c) => c.head) && p.layout !== 'cards'" class="lp-row pk-colhead">
          <span class="pk-main" />
          <span v-for="col in columns" :key="col.id" class="pk-fact" :style="colStyle[col.id]" :data-priority="col.priority || 1">{{ plainText(col.head || '') }}</span>
          <span class="codicon codicon-check lp-check pk-check" />
        </div>
        <div ref="rowsEl" class="pk-rows" role="listbox">
          <template v-for="(entry, i) in rows" :key="i">
            <DropdownSectionHeader v-if="entry.group" class="pk-grp">{{ plainText(entry.group.label) }}<span v-if="entry.group.count != null" class="pk-grp-n">{{ entry.group.count }}</span></DropdownSectionHeader>
            <div
              v-else-if="entry.item"
              role="option"
              :aria-selected="entry.item.id === p.selected"
              class="lp-row pk-row"
              :class="[{ active: entry.item.id === p.selected, off: !!entry.item.disabled }, entry.item.tone ? 'tone-' + entry.item.tone : '', entry.item.node ? 'node-' + entry.item.node : '']"
              :style="entry.item.depth ? { paddingLeft: 6 + entry.item.depth * 14 + 'px' } : undefined"
              :title="typeof entry.item.disabled === 'string' ? entry.item.disabled : undefined"
              :data-sel="entry.item.id === p.selected ? '1' : undefined"
              @mousedown.prevent
              @click.stop="ctx.event({ ev: entry.item.id === p.selected ? 'activate' : 'select', id: node.id, item: entry.item.id })"
              @dblclick.stop="ctx.event({ ev: 'activate', id: node.id, item: entry.item.id })"
            >
              <span v-if="entry.item.mark" class="pk-mark">{{ String(entry.item.mark.text || '').slice(0, 2) }}</span>
              <OmpIcon v-else-if="entry.item.icon" :name="entry.item.icon" class="pk-row-icon" />
              <span v-else-if="entry.item.dot" class="pk-dot" :class="'tone-' + entry.item.dot" />
              <span class="pk-main">
                <span class="lp-label pk-label" :class="{ 'ts-mono': entry.item.mono }">
                  <template v-if="hitParts(entry.item)"><template v-for="(h, j) in hitParts(entry.item)" :key="j"><mark v-if="h.hit" class="pk-hit">{{ h.text }}</mark><template v-else>{{ h.text }}</template></template></template>
                  <Spans v-else :value="entry.item.label" />
                </span>
                <span v-if="entry.item.chips?.length || entry.item.badges?.length" class="pk-chips">
                  <span v-for="(chip, j) in entry.item.chips || []" :key="'c' + j" class="pk-chip" :class="{ on: chip.on, auto: chip.auto }">{{ plainText(chip.text || chip.label || chip) }}</span>
                  <span v-for="(b, j) in entry.item.badges || []" :key="'b' + j" class="pk-chip">{{ plainText(b.text || b.label || b) }}</span>
                </span>
                <span v-if="entry.item.detail" class="lp-detail pk-detail" :title="plainText(entry.item.detail)"><Spans :value="entry.item.detail" /></span>
              </span>
              <template v-if="columns.length">
                <span v-for="col in columns" :key="col.id" class="pk-fact" :class="{ 'ts-dim': col.format === 'dim' }" :style="colStyle[col.id]" :data-priority="col.priority || 1">
                  <span v-if="col.format === 'bar' && typeof factOf(entry.item, col.id) === 'number'" class="pk-lvl"><span class="fill" :style="{ width: Math.round(Math.max(0, Math.min(1, factOf(entry.item, col.id))) * 100) + '%' }" /></span>
                  <Spans v-else :value="factOf(entry.item, col.id) == null ? '' : formatFact(factOf(entry.item, col.id), col.format)" />
                </span>
              </template>
              <template v-else-if="entry.item.facts && typeof entry.item.facts === 'object'">
                <span v-for="(v, k) in entry.item.facts" :key="k" class="pk-fact"><Spans :value="formatFact(v)" /></span>
              </template>
              <span class="codicon codicon-check lp-check pk-check" :class="{ on: current.has(entry.item.id) }" />
            </div>
          </template>
          <div v-if="!rows.length" class="lp-empty pk-empty"><Spans :value="emptyText" /></div>
        </div>
      </div>
      <div v-if="hasPreview" class="pk-pv">
        <TspKids :node="node" />
      </div>
    </div>

    <div class="cp-hint">
      <span v-for="h in listHints" :key="h">{{ h }}</span>
      <span v-for="a in hintActions" :key="a.id" class="pk-hint-act" :class="{ on: a.on }" @mousedown.prevent @click.stop="act(a.id)">{{ a.label || a.id }}<span v-if="keysOf(a)" class="cp-kbd pk-hint-key">{{ keysOf(a) }}</span></span>
      <span v-for="a in headActions.filter((x) => x.end)" :key="'e' + a.id">{{ keysOf(a) ? keysOf(a) + ' to ' + String(a.label || a.id).toLowerCase() : '' }}</span>
    </div>

    <Dropdown
      v-if="scopeOpen"
      :is-visible="scopeOpen"
      :position="scopePos"
      fit-content
      :min-width="200"
      :should-auto-focus="false"
      :selected-index="scopeIndex"
      :offset-y="4"
      prefer-placement="below"
      :close-selectors="['.pk-scope-btn']"
      @close="scopeOpen = false"
    >
      <template #content>
        <template v-for="(r, i) in scopeRows" :key="i">
          <DropdownSectionHeader v-if="r.header" :text="r.header" />
          <DropdownItem v-else :item="r.item" :index="r.index" :is-selected="r.item.id === p.scope" @click="pickScope(r.item.id)" />
        </template>
      </template>
    </Dropdown>
  </div>
</template>

<script setup lang="ts">
/**
 * picker: omp's list pickers (/model, /agents, /extensions, /resume, /tree, thinking
 * level, …) drawn as the Claude UI's command panel (ListPanel / CommandPanel, shared
 * look in components/CommandPanel/panel.css). OmpPage puts it in the input's frame, in
 * place of the composer, as the Claude UI does with its menus.
 *   header: title, count, "filter: <query>" with omp's caret; the primary action and
 *           Close (end) as text buttons with their key
 *   toolbar: scope as a button opening the uic Dropdown (grouped, disabled = reason),
 *           tabs as panel actions; one line, scrolls sideways
 *   list:   lp-row rows by `order` (group headers), mark / icon / dot, label (hits
 *           marked), chips, detail, facts by `columns` (hidden by priority), check on
 *           the current entries; `cards` = two-line rows, `tree` = indented by depth
 *   preview: the picker's children in a side column, in a wide pane only
 *   hint:   the other actions (clickable, with their key) and the list keys
 * omp owns the query, selection and scroll (keys go to it); a click on a row selects
 * it, a click on the selected row (or a double click) activates it.
 */
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
import '../../components/CommandPanel/panel.css';
import { Dropdown, DropdownItem, DropdownSectionHeader } from '../../components/Dropdown';
import Spans from '../Spans.vue';
import OmpIcon from '../OmpIcon.vue';
import TspKids from '../TspKids.vue';
import Badge from '../../components/Common/Badge.vue';
import type { TspNode } from '../doc';
import { codiconOf, formatFact, keyLabel, plainText } from '../format';
import { useOmp } from '../context';

const props = defineProps<{ node: TspNode }>();
const ctx = useOmp();
const rowsEl = ref<HTMLElement>();
const p = computed(() => props.node.p);
const query = computed(() => String(p.value.query ?? ''));
const cursor = computed(() => Math.max(0, Math.min(query.value.length, p.value.cursor ?? query.value.length)));
const scopes = computed<any[]>(() => (Array.isArray(p.value.scopes) ? p.value.scopes : []));
const tabs = computed<any[]>(() => (Array.isArray(p.value.tabs) ? p.value.tabs : []));
const columns = computed<any[]>(() => (Array.isArray(p.value.columns) ? p.value.columns : []));
const current = computed(() => new Set<string>(p.value.current || []));
const actions = computed<any[]>(() => (Array.isArray(p.value.actions) ? p.value.actions : []));
// the primary action and Close sit in the header (as a command panel's actions); the rest
// go in the key hint row, still clickable
const headActions = computed(() => actions.value.filter((a) => a.primary || a.end));
const hintActions = computed(() => actions.value.filter((a) => !a.primary && !a.end));
const keysOf = (a: any) => (Array.isArray(a.keys) && a.keys.length ? a.keys.map(keyLabel).join('+') : '');
const listHints = computed(() => {
  const h = ['↑/↓ to select'];
  if (p.value.query != null) h.push('type to filter');
  if (tabs.value.length) h.push('←/→ tab');
  return h;
});

const total = computed(() => (typeof p.value.total === 'number' && p.value.total > 0 ? String(p.value.total) : ''));
const titleText = computed(() => plainText(p.value.title) || (p.value.noun ? String(p.value.noun)[0].toUpperCase() + String(p.value.noun).slice(1) : ''));

// scope: one button opening the Claude UI's dropdown, grouped as omp groups them
const scopeBtn = ref<HTMLElement>();
const scopeOpen = ref(false);
const scopePos = ref({ top: 0, left: 0, width: 0, height: 0 });
const scopeCur = computed(() => scopes.value.find((s) => s.id === p.value.scope) ?? scopes.value[0]);
const scopeRows = computed(() => {
  const out: { header?: string; item?: any; index: number }[] = [];
  let i = 0;
  scopes.value.forEach((s, j) => {
    if (s.group && s.group !== (scopes.value[j - 1] || {}).group) out.push({ header: String(s.group), index: -1 });
    out.push({
      index: i++,
      item: {
        id: s.id,
        label: plainText(s.label) + (s.count != null ? '  ' + s.count : ''),
        detail: typeof s.disabled === 'string' ? s.disabled : undefined,
        icon: s.icon && !String(s.icon).startsWith('provider:') ? 'codicon-' + (codiconOf(s.icon) || 'circle-small') : undefined,
        disabled: !!s.disabled,
        checked: s.id === p.value.scope,
      },
    });
  });
  return out;
});
const scopeIndex = computed(() => scopeRows.value.find((r) => r.item?.id === p.value.scope)?.index ?? -1);
function toggleScope(): void {
  const r = scopeBtn.value?.getBoundingClientRect();
  if (r) scopePos.value = { top: r.top, left: r.left, width: r.width, height: r.height };
  scopeOpen.value = !scopeOpen.value;
  ctx.focusKeys();
}
function pickScope(id: string): void {
  scopeOpen.value = false;
  act('scope', id);
  ctx.focusKeys();
}
onBeforeUnmount(() => { scopeOpen.value = false; });

// a click in the panel (not on a control) keeps the keyboard with omp
function onMouseDown(e: MouseEvent): void {
  if ((e.target as HTMLElement).closest('button, a, .lp-row, .pk-pv')) return;
  e.preventDefault();
  ctx.focusKeys();
}

const items = computed(() => {
  const m = new Map<string, any>();
  const list = Array.isArray(p.value.items) ? p.value.items : p.value.items && typeof p.value.items === 'object' ? Object.values(p.value.items) : [];
  for (const it of list as any[]) if (it && it.id) m.set(it.id, it);
  return m;
});
const rows = computed(() => {
  const order = Array.isArray(p.value.order) && p.value.order.length ? p.value.order : Array.from(items.value.keys());
  const out: { group?: any; item?: any }[] = [];
  for (const entry of order) {
    if (entry && typeof entry === 'object') out.push({ group: entry });
    else if (items.value.has(entry)) out.push({ item: items.value.get(entry) });
  }
  return out;
});
const emptyText = computed<unknown>(() => (p.value.state === 'loading' ? 'Loading…' : p.value.state === 'error' ? p.value.message : p.value.empty || 'No ' + (p.value.noun || 'items')));
// preview "side": the picker's children beside the list (wide pane only, by container query)
const hasPreview = computed(() => p.value.preview !== 'none' && props.node.c.length > 0);

// every row and the header give a column the same width (its longest value or head), so
// the facts line up under their heads and the name gets the rest of the row
const colStyle = computed(() => {
  const out: Record<string, Record<string, string>> = {};
  for (const col of columns.value) {
    let n = plainText(col.head || '').length;
    if (col.format === 'bar') n = Math.max(n, 6);
    else for (const it of items.value.values()) {
      const v = factOf(it, col.id);
      if (v != null) n = Math.max(n, plainText(formatFact(v, col.format)).length);
    }
    out[col.id] = { width: 'calc(' + Math.max(n, 2) + 'ch + 2px)' };
  }
  return out;
});

function factOf(it: any, id: string): any {
  return it.facts ? it.facts[id] : undefined;
}
/** label split at the ranges in hits ([[from, to], …] or [from, …]) */
function hitParts(it: any): { text: string; hit: boolean }[] | null {
  const hits = p.value.hits && p.value.hits[it.id];
  if (!hits || typeof it.label !== 'string') return null;
  const text: string = it.label;
  const ranges = (Array.isArray(hits) ? hits : []).map((x: any) => (Array.isArray(x) ? x : [x, x + 1])).sort((a: number[], b: number[]) => a[0] - b[0]);
  const out: { text: string; hit: boolean }[] = [];
  let at = 0;
  for (const [from, to] of ranges) {
    if (from < at) continue;
    out.push({ text: text.slice(at, from), hit: false });
    out.push({ text: text.slice(from, to), hit: true });
    at = to;
  }
  out.push({ text: text.slice(at), hit: false });
  return out;
}

function act(id: string, value?: unknown): void {
  const ev: Record<string, unknown> = { ev: 'action', id: props.node.id, act: id };
  if (value !== undefined) ev.value = value;
  ctx.event(ev);
}

// the selected row stays in view as omp moves the selection
watch(() => p.value.selected, async () => {
  await nextTick();
  const sel = rowsEl.value?.querySelector('[data-sel]');
  try { sel?.scrollIntoView({ block: 'nearest' }); } catch { /* detached */ }
}, { immediate: true });
</script>

<style scoped>
/* omp's large pickers (size lg: /model, /resume, /tree, …) keep one height whatever
   their content, so the list and the preview get room and the frame does not jump
   while filtering; OmpPage lets them fill the space under a compact welcome */
.k-picker.fill {
  height: min(70cqh, 560px);
}
/* the frame is the input's (.full-input-box, drawn by OmpPage); this fills it */
.k-picker {
  display: flex;
  flex-direction: column;
  min-height: 0;
  /* cqh: the OMP page's height (.omp-page is a size container); vh would grow with a
     font-size zoom on the document root */
  max-height: min(70cqh, 560px);
  outline: none;
  user-select: none;
  cursor: default;
  font-size: 12px;
  line-height: 16px;
  color: var(--cs-fg);
  container-type: inline-size;
}
.cp-header {
  flex: none;
}
.cp-title {
  display: flex;
  align-items: center;
  min-width: 0;
}
.pk-icon {
  margin-right: 6px;
  font-size: 13px;
  color: var(--cs-fg-52);
}
.pk-count {
  margin-left: 6px;
  color: var(--cs-fg-36);
  font-size: 11px;
}
.pk-filter {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: pre;
  cursor: text;
}
.pk-caret {
  display: inline-block;
  width: 1px;
  height: 13px;
  margin: 0 1px -2px;
  background: var(--vscode-editorCursor-foreground, var(--cs-fg));
  animation: pk-blink 1.06s steps(1) infinite;
}
@keyframes pk-blink {
  50% { opacity: 0; }
}
.pk-toolbar {
  flex: none;
  display: flex;
  align-items: center;
  gap: 2px;
  height: 26px;
  overflow-x: auto;
  overflow-y: hidden;
  scrollbar-width: none;
  margin-bottom: 2px;
}
.pk-toolbar::-webkit-scrollbar {
  display: none;
}
.pk-toolbar .cp-action {
  flex: none;
}
.pk-toolbar .cp-action.empty {
  color: var(--cs-fg-36);
}
.pk-scope-btn {
  gap: 6px;
  max-width: 220px;
}
.pk-scope-btn.focus {
  box-shadow: inset 0 0 0 1px var(--vscode-focusBorder);
}
.pk-scope-label {
  overflow: hidden;
  text-overflow: ellipsis;
}
.pk-scope-btn .codicon {
  font-size: 12px;
  color: var(--cs-fg-52);
}
.pk-sep {
  flex: none;
  width: 1px;
  height: 14px;
  margin: 0 6px;
  background: var(--cs-fg-12);
}
.pk-body {
  flex: 1;
  display: flex;
  min-height: 0;
  border-top: 1px solid var(--cs-fg-8);
  padding-top: 4px;
}
.pk-center {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-width: 0;
  min-height: 0;
}
.pk-rows {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
}
.pk-rows > * {
  flex-shrink: 0;
}
.pk-row {
  font-size: 13px;
  line-height: 20px;
  white-space: nowrap;
  overflow: hidden;
}
.pk-row:hover:not(.active) {
  background: var(--cs-fg-4);
}
.pk-row.off {
  opacity: 0.5;
}
.pk-colhead {
  cursor: default;
  font-size: 11px;
  line-height: 16px;
  color: var(--cs-fg-36);
}
.pk-main {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
}
/* the name keeps its room; chips and detail give way first (much larger shrink factor) */
.pk-label {
  flex: 0 1 auto;
  min-width: 0;
  max-width: none;
}
/* chips that do not fit drop out whole (they wrap onto a hidden second line) */
.pk-chips {
  flex: 0 1000 auto;
  min-width: 0;
  display: flex;
  flex-wrap: wrap;
  column-gap: 8px;
  height: 20px;
  overflow: hidden;
}
.pk-detail {
  flex: 0 1000 auto;
  min-width: 0;
  font-size: 12px;
}
.pk-fact {
  flex: none;
  text-align: right;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  color: var(--cs-fg-52);
}
@container (max-width: 560px) {
  .pk-fact[data-priority='1'] { display: none; }
}
@container (max-width: 420px) {
  .pk-fact { display: none; }
}
.pk-check {
  flex: none;
  margin-left: 2px;
  visibility: hidden;
}
.pk-check.on {
  visibility: visible;
}
.pk-lvl {
  display: inline-block;
  width: 40px;
  height: 4px;
  border-radius: 2px;
  background: var(--cs-fg-12);
  overflow: hidden;
  vertical-align: middle;
}
.pk-lvl .fill {
  display: block;
  height: 100%;
  background: var(--cs-fg-66);
}
.pk-chip {
  flex: none;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 11px;
  line-height: 20px;
  color: var(--cs-fg-36);
}
/* the first chip shrinks with an ellipsis instead of being clipped mid-word; the
   others still drop out whole */
.pk-chip:first-child {
  flex: 0 1 auto;
  min-width: 0;
}
.pk-chip.on {
  color: var(--vscode-charts-orange);
  font-weight: 600;
}
.pk-mark {
  flex: none;
  width: 18px;
  height: 18px;
  border-radius: 4px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 9px;
  font-weight: 700;
  color: var(--cs-fg-66);
  background: var(--cs-fg-8);
}
.pk-row-icon {
  flex: none;
  color: var(--cs-fg-52);
}
.pk-dot {
  flex: none;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--cs-fg-36);
}
.pk-dot.tone-success { background: var(--vscode-charts-green, #89d185); }
.pk-dot.tone-warning { background: var(--vscode-editorWarning-foreground, #cca700); }
.pk-dot.tone-error { background: var(--vscode-errorForeground, #f48771); }
.pk-dot.tone-accent { background: var(--vscode-textLink-foreground); }
.pk-hit {
  background: transparent;
  color: var(--vscode-textLink-foreground);
  font-weight: 600;
}
.pk-grp {
  display: flex;
  gap: 6px;
  padding: 6px 6px 2px;
  font-size: 11px;
  text-transform: uppercase;
  letter-spacing: 0.04em;
}
.pk-grp-n {
  font-weight: 400;
}
.pk-empty {
  padding: 12px 0;
}
.pk-pv {
  flex: none;
  display: none;
  flex-direction: column;
  gap: 4px;
  width: 38%;
  max-width: 360px;
  overflow-y: auto;
  padding: 2px 0 2px 12px;
  margin-left: 8px;
  border-left: 1px solid var(--cs-fg-12);
  font-size: 12px;
  line-height: 18px;
  user-select: text;
}
@container (min-width: 720px) {
  .pk-pv { display: flex; }
}
.layout-cards .pk-row {
  align-items: flex-start;
  white-space: normal;
}
.layout-cards .pk-main {
  flex-direction: column;
  align-items: flex-start;
  gap: 0;
}
.layout-cards .pk-detail {
  white-space: normal;
}
/* two-line rows: the dot / mark / icon sit level with the first line (20px), not the row top */
.layout-cards .pk-dot {
  margin-top: 7px;
}
.layout-cards .pk-mark {
  margin-top: 1px;
}
.layout-cards .pk-row-icon {
  margin-top: 2px;
}
.layout-cards .pk-fact,
.layout-cards .pk-check {
  line-height: 20px;
}
/* the preview never scrolls sideways: long values (paths) wrap */
.pk-pv {
  overflow-x: hidden;
}
.cp-hint {
  flex: none;
}
.pk-hint-act {
  cursor: pointer;
  border-radius: 3px;
}
.pk-hint-key {
  margin-left: 4px;
}
.pk-hint-act:hover {
  color: var(--cs-fg-74);
}
.pk-hint-act.on {
  color: var(--cs-fg-66);
}
</style>
