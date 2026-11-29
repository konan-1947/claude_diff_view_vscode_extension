<template>
  <div class="k-prefs cursor-settings-pane-outer-wrapper">
    <div class="pf-scroll custom-scroll-container">
      <div class="cursor-settings-layout-main pf-layout">
        <div class="cursor-settings-sidebar pf-sidebar">
          <div class="pf-brand">
            <span class="pf-title">{{ plainText(p.title) || 'Settings' }}</span>
            <button type="button" class="cp-action pf-close" title="Close (esc)" @click.stop="act('close')"><span class="codicon codicon-close" /></button>
          </div>
          <div class="cursor-settings-sidebar-content">
            <div v-if="search" class="pf-search" :class="{ focused: searchFocused }" @mousedown.prevent="focusSearch">
              <span class="codicon codicon-search" />
              <span class="pf-search-text">{{ searchText.slice(0, searchCursor) }}<span v-if="searchFocused" class="pf-caret" />{{ searchText.slice(searchCursor) }}<span v-if="!searchText" class="pf-ph">{{ search.p.placeholder || 'Search settings' }}</span></span>
            </div>
            <div class="cursor-settings-sidebar-cells">
              <template v-for="(pg, i) in pages" :key="pg.id">
                <div v-if="pg.group && pg.group !== (pages[i - 1] || {}).group" class="pf-group">{{ pg.group }}</div>
                <div
                  class="cursor-settings-sidebar-cell"
                  :class="{ 'cursor-settings-sidebar-cell-active': pg.id === p.page, off: !!pg.disabled }"
                  :title="typeof pg.disabled === 'string' ? pg.disabled : undefined"
                  @click.stop="act('page', pg.id)"
                >
                  <OmpIcon :name="pg.icon || 'settings'" class="pf-page-icon" />
                  <span class="cursor-settings-sidebar-cell-label">{{ pg.label || pg.id }}</span>
                  <span v-if="pg.changed" class="pf-n" :title="pg.changed + ' changed'">{{ pg.changed }}</span>
                </div>
              </template>
            </div>
          </div>
        </div>

        <div class="cursor-settings-pane-content">
          <SettingsTab :title="pageTitle" :description="p.lead ? plainText(p.lead) : undefined">
            <!-- narrow pane: the sidebar folds into this row -->
            <div class="pf-narrow-bar">
              <Dropdown :model-value="p.page" :options="pageOptions" @update:model-value="(v: string) => act('page', v)" />
              <div v-if="search" class="pf-search" :class="{ focused: searchFocused }" @mousedown.prevent="focusSearch">
                <span class="codicon codicon-search" />
                <span class="pf-search-text">{{ searchText.slice(0, searchCursor) }}<span v-if="searchFocused" class="pf-caret" />{{ searchText.slice(searchCursor) }}<span v-if="!searchText" class="pf-ph">{{ search.p.placeholder || 'Search settings' }}</span></span>
              </div>
              <button type="button" class="cp-action" title="Close (esc)" @click.stop="act('close')"><span class="codicon codicon-close" /></button>
            </div>

            <div v-if="extras.length" class="pf-extras">
              <TspNode v-for="id in extras" :id="id" :key="id" />
            </div>

            <SettingsSection v-for="(sec, si) in sections" :key="sec.id || si" :title="sec.title ? plainText(sec.title) : undefined">
              <SettingsSubSection>
                <SettingsCell
                  v-for="(row, ri) in sec.rows"
                  :key="row.id"
                  :divider="Number(ri) > 0"
                  class="pf-row"
                  :class="{ focused: p.focus === row.id, off: !!row.disabled }"
                  @click="ctx.event({ ev: 'select', id: node.id, item: row.id })"
                >
                  <template #label>
                    <span>{{ row.label || row.id }}</span>
                    <span v-if="row.changed" class="pf-changed" title="Changed from the default" />
                  </template>
                  <template v-if="row.hint || (row.changed && row.defaultLabel) || row.warning || typeof row.disabled === 'string'" #description>
                    <div v-if="row.hint">{{ plainText(row.hint) }}</div>
                    <div v-if="row.changed && row.defaultLabel" class="pf-default">Default: {{ plainText(row.defaultLabel) }}</div>
                    <div v-if="row.warning" class="pf-warn"><span class="codicon codicon-warning" /> {{ plainText(row.warning) }}</div>
                    <div v-if="typeof row.disabled === 'string'">{{ row.disabled }}</div>
                  </template>
                  <template #trailing>
                    <div class="pf-ctl" :class="{ 'ts-mono': row.control?.mono }" @click.stop>
                      <div v-if="row.control?.k === 'switch'" class="cursor-settings-cell-switch-container">
                        <Switch :model-value="!!row.control.on" @update:model-value="(v: boolean) => pick(row, v)" />
                      </div>
                      <template v-else-if="row.control?.k === 'choice'">
                        <div v-if="segmented(row.control)" class="pf-seg">
                          <button
                            v-for="o in row.control.options || []"
                            :key="String(o.value)"
                            type="button"
                            class="cp-action"
                            :class="{ active: o.value === row.control.value }"
                            @click="pick(row, o.value)"
                          >{{ o.label ?? o.value }}</button>
                        </div>
                        <div v-else class="pf-pick-wrap">
                          <Dropdown :model-value="row.control.value" :options="options(row.control)" menu-align="right" @update:model-value="(v: unknown) => pick(row, v)" />
                          <!-- omp's own menu, opened from the keyboard (Enter on the row) -->
                          <div v-if="p.editing && p.editing.row === row.id" class="solid-dropdown-menu pf-menu">
                            <div
                              v-for="o in row.control.options || []"
                              :key="String(o.value)"
                              class="solid-dropdown-item pf-opt"
                              :data-highlighted="o.value === (p.editing.option ?? row.control.value) ? '' : undefined"
                              @click="pick(row, o.value)"
                            >{{ o.label ?? o.value }}</div>
                          </div>
                        </div>
                      </template>
                      <div v-else-if="row.control?.k === 'number'" class="pf-num-box">
                        <button type="button" class="pf-step" title="Less" @click="step(row, -1)"><span class="codicon codicon-remove" /></button>
                        <span class="pf-num">{{ numberLabel(row.control) }}</span>
                        <button type="button" class="pf-step" title="More" @click="step(row, 1)"><span class="codicon codicon-add" /></button>
                      </div>
                      <button
                        v-else-if="row.control?.k === 'text'"
                        type="button"
                        class="pf-in"
                        :class="{ ph: !row.control.value && !(p.editing && p.editing.row === row.id), editing: p.editing && p.editing.row === row.id }"
                        @click="ctx.event({ ev: 'activate', id: node.id, item: row.id }); ctx.focusKeys()"
                      >{{ textLabel(row) }}<span v-if="p.editing && p.editing.row === row.id" class="pf-caret" /></button>
                      <template v-else-if="row.control?.k === 'keys'">
                        <span v-for="(chord, i) in row.control.keys || []" :key="i" class="pf-keys"><kbd v-for="(k, j) in chord || []" :key="j" class="tsp-kbd">{{ k }}</kbd></span>
                      </template>
                      <div v-else-if="row.control?.k === 'multi'" class="pf-seg">
                        <button
                          v-for="o in row.control.options || []"
                          :key="String(o.value ?? o)"
                          type="button"
                          class="cp-action"
                          :class="{ active: (row.control.values || []).includes(o.value ?? o) }"
                          @click="toggleMulti(row, o.value ?? o)"
                        >{{ o.label ?? o.value ?? o }}</button>
                      </div>
                      <Button v-else-if="row.control?.k === 'action'" variant="secondary" size="small" @click="act(row.control.act || 'edit', row.id)">{{ row.control.label || 'Edit…' }}</Button>
                    </div>
                  </template>
                </SettingsCell>
              </SettingsSubSection>
            </SettingsSection>

            <div class="cp-hint pf-hint">
              <span>↑/↓ to move</span>
              <span>Enter to change</span>
              <span>Tab for pages</span>
              <span v-if="search">type to search</span>
              <span>Esc to close</span>
            </div>
          </SettingsTab>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
/**
 * prefs: omp's /settings drawn as the Claude UI's Settings page (SettingsPage layout,
 * shared sidebar look, SettingsTab / SettingsSection / SettingsSubSection / SettingsCell,
 * Switch and the settings Dropdown). OmpPage gives it the whole chat area, as the
 * Claude UI opens Settings as a page. Every change goes back to omp, which answers
 * with the new values: a page is `action page`, a value `change`, a menu or a text
 * `activate` (omp's own menu, opened from the keyboard, shows as p.editing).
 * A narrow pane folds the sidebar into a page button (container query).
 */
import { computed } from 'vue';
import '../../components/settings/settings-sidebar.css';
import '../../components/CommandPanel/panel.css';
import SettingsTab from '../../components/settings/SettingsTab.vue';
import SettingsSection from '../../components/settings/SettingsSection.vue';
import SettingsSubSection from '../../components/settings/SettingsSubSection.vue';
import Dropdown from '../../components/Common/Dropdown.vue';
import TspNode from '../TspNode.vue';
import SettingsCell from '../../components/settings/SettingsCell.vue';
import Switch from '../../components/Common/Switch.vue';
import Button from '../../components/Common/Button.vue';
import OmpIcon from '../OmpIcon.vue';
import type { TspNode as Node } from '../doc';
import { plainText } from '../format';
import { useOmp } from '../context';

const props = defineProps<{ node: Node }>();
const ctx = useOmp();
const p = computed(() => props.node.p);
const pages = computed<any[]>(() => p.value.pages || []);
const sections = computed<any[]>(() => (p.value.sections || []).filter((s: any) => s.rows && s.rows.length));

const kids = computed(() => props.node.c.map((id) => ctx.doc.get(id)).filter((n): n is Node => !!n && !n.p.hidden));
// omp's search box (an input node) goes in the sidebar; the rest (status line preview, …) under the page lead
const search = computed(() => kids.value.find((n) => String(n.p.role).startsWith('omp.prefs.search')));
const extras = computed(() => kids.value.filter((n) => n !== search.value).map((n) => n.id));
const searchText = computed(() => String(search.value?.p.text ?? ''));
const searchCursor = computed(() => Math.max(0, Math.min(searchText.value.length, Number(search.value?.p.cursor ?? searchText.value.length))));
const searchFocused = computed(() => !!search.value && ctx.doc.focusId.value === search.value.id);
function focusSearch(): void {
  if (search.value && !searchFocused.value) ctx.event({ ev: 'focus', id: search.value.id });
  ctx.focusKeys();
}
const curPage = computed(() => pages.value.find((pg) => pg.id === p.value.page) ?? pages.value[0]);
const pageTitle = computed(() => plainText(curPage.value?.label || curPage.value?.id || p.value.title || 'Settings'));
const pageOptions = computed(() => pages.value.map((pg) => ({ value: pg.id, label: String(pg.label || pg.id) + (pg.changed ? '  ' + pg.changed : '') })));
// the cells: changed rows carry a dot; omp's focused row is outlined (keyboard)
function options(c: any): { label: string; value: any }[] {
  return (c.options || []).map((o: any) => ({ label: String(o.label ?? o.value), value: o.value, description: o.hint ? plainText(o.hint) : undefined }));
}
function pick(row: any, v: unknown): void {
  change(row, v);
  ctx.focusKeys();
}

function act(id: string, value?: unknown): void {
  const ev: Record<string, unknown> = { ev: 'action', id: props.node.id, act: id };
  if (value !== undefined) ev.value = value;
  ctx.event(ev);
}
function change(row: any, value: unknown): void {
  ctx.event({ ev: 'change', id: props.node.id, item: row.id, value });
}
function segmented(c: any): boolean {
  const opts = c.options || [];
  return c.style === 'segmented' || (c.style !== 'menu' && opts.length >= 2 && opts.length <= 4
    && opts.reduce((a: number, o: any) => a + String(o.label ?? o.value).length, 0) <= 28);
}
function choiceLabel(c: any): string {
  const cur = (c.options || []).find((o: any) => o.value === c.value);
  return String(cur ? (cur.label ?? cur.value) : (c.value ?? ''));
}
function numberLabel(c: any): string {
  const v = Number(c.value) || 0;
  return c.labels && c.labels[String(v)] ? String(c.labels[String(v)]) : v + (c.unit ? ' ' + c.unit : '');
}
function step(row: any, dir: number): void {
  const c = row.control;
  const v = (Number(c.value) || 0) + dir * (c.step || 1);
  change(row, c.min != null && v < c.min ? c.min : c.max != null && v > c.max ? c.max : v);
}
function textLabel(row: any): string {
  const c = row.control;
  if (p.value.editing && p.value.editing.row === row.id) return String(p.value.editing.draft ?? '');
  if (c.secret && c.value) return '••••••';
  return String(c.value || c.placeholder || 'Not set');
}
function toggleMulti(row: any, v: unknown): void {
  const cur: unknown[] = row.control.values || [];
  change(row, cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v]);
}
</script>

<style scoped>
/* the whole chat area (OmpPage), as the Claude UI's Settings page */
.k-prefs {
  position: absolute;
  inset: 0;
  z-index: 6;
  container-type: inline-size;
}
.pf-scroll {
  height: 100%;
  overflow-y: auto;
  overflow-x: hidden;
  scrollbar-gutter: stable;
}
/* the page's own 48px gutters are for a whole editor tab; a chat pane is narrower */
.pf-layout {
  gap: 32px;
  padding: 0 24px;
}
.pf-sidebar {
  padding-top: 40px;
}
.pf-brand {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  padding: 0 6px;
  height: 24px;
}
.pf-title {
  font-size: 12px;
  font-weight: 600;
  color: var(--cursor-text-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.pf-close .codicon {
  font-size: 14px;
}
.pf-search {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  min-width: 0;
  padding: 5px 6px;
  box-sizing: border-box;
  font-size: 12px;
  line-height: 16px;
  border: 1px solid color-mix(in srgb, var(--vscode-input-border, var(--cs-fg-20)) 50%, transparent);
  background: var(--vscode-input-background);
  color: var(--vscode-input-foreground);
  border-radius: 4px;
  cursor: text;
}
.pf-search.focused {
  border-color: var(--vscode-focusBorder);
}
.pf-search .codicon {
  font-size: 13px;
  color: var(--cursor-text-tertiary);
}
.pf-search-text {
  min-width: 0;
  overflow: hidden;
  white-space: pre;
}
.pf-ph {
  color: var(--vscode-input-placeholderForeground);
}
.pf-caret {
  display: inline-block;
  width: 1px;
  height: 13px;
  margin: 0 1px -2px;
  background: var(--vscode-editorCursor-foreground, var(--cs-fg));
  animation: pf-blink 1.06s steps(1) infinite;
}
@keyframes pf-blink {
  50% { opacity: 0; }
}
.pf-group {
  margin: 10px 6px 2px;
  font-size: 11px;
  color: var(--cursor-text-tertiary);
}
.pf-page-icon {
  font-size: 14px;
}
.cursor-settings-sidebar-cell.off {
  opacity: 0.5;
}
.pf-n {
  margin-left: auto;
  font-size: 11px;
  color: var(--cursor-text-tertiary);
}
.pf-narrow-bar {
  display: none;
  align-items: center;
  gap: 8px;
  padding: 0 8px;
}
.pf-narrow-bar .pf-search {
  flex: 1;
}
.pf-extras {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 8px 10px;
  border-radius: 8px;
  background: var(--cursor-bg-tertiary, var(--cs-fg-4));
  font-size: 12px;
}
.pf-row.focused {
  box-shadow: inset 0 0 0 1px var(--vscode-focusBorder);
  border-radius: 8px;
}
.pf-row.off {
  opacity: 0.55;
}
.pf-changed {
  display: inline-block;
  width: 6px;
  height: 6px;
  margin-left: 6px;
  border-radius: 50%;
  background: var(--vscode-textLink-foreground);
  vertical-align: middle;
}
.pf-default {
  color: var(--cursor-text-tertiary);
}
.pf-warn {
  color: var(--vscode-editorWarning-foreground);
}
.pf-ctl {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  justify-content: flex-end;
}
.pf-seg {
  display: flex;
  flex-wrap: wrap;
  gap: 2px;
  justify-content: flex-end;
}
.pf-seg .cp-action {
  font-size: 12px;
}
.pf-pick-wrap {
  position: relative;
}
.pf-menu {
  position: absolute;
  right: 0;
  top: calc(100% + 4px);
  max-height: 260px;
  overflow-y: auto;
  max-width: 240px;
  z-index: 20;
}
.pf-opt {
  cursor: pointer;
}
.pf-num-box {
  display: inline-flex;
  align-items: center;
  border: 1px solid var(--cursor-stroke-primary, var(--cs-fg-20));
  border-radius: 6px;
  overflow: hidden;
}
.pf-step {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  border: 0;
  background: transparent;
  color: var(--cursor-text-secondary);
  cursor: pointer;
}
.pf-step:hover {
  background: var(--vscode-list-hoverBackground);
  color: var(--cursor-text-primary);
}
.pf-step .codicon {
  font-size: 12px;
}
.pf-num {
  min-width: 52px;
  padding: 0 6px;
  text-align: center;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}
.pf-in {
  min-width: 140px;
  max-width: 260px;
  padding: 3px 6px;
  text-align: left;
  font: inherit;
  font-size: 12px;
  border: 1px solid var(--vscode-input-border, var(--cursor-stroke-primary));
  border-radius: 4px;
  background: var(--vscode-input-background);
  color: var(--vscode-input-foreground);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  cursor: text;
}
.pf-in.ph {
  color: var(--vscode-input-placeholderForeground);
}
.pf-in.editing {
  border-color: var(--vscode-focusBorder);
}
.pf-keys {
  display: inline-flex;
  gap: 2px;
}
.pf-hint {
  padding: 0 8px;
}
/* narrow pane: no sidebar; the page button, search and close sit above the content */
@container (max-width: 640px) {
  .pf-sidebar { display: none; }
  .pf-narrow-bar { display: flex; }
  .pf-layout { padding: 0 12px; }
  .k-prefs :deep(.cursor-settings-tab) { padding-top: 16px; }
}
</style>
