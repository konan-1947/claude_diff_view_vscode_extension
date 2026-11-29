<template>
  <div
    ref="el"
    class="lp-row git-file"
    :class="{ active: selected }"
    :style="depth ? { paddingLeft: 6 + depth * 14 + 'px' } : undefined"
    :title="title"
    @mousedown.prevent
    @click.stop="onClick"
    @dblclick.stop="ctx.event({ ev: 'activate', id: listId, item: node.id })"
    @contextmenu="onHold"
  >
    <FileIcon :file-name="name" :is-directory="isDir" :folder-path="isDir ? label : undefined" :size="16" />
    <span class="lp-label git-name">{{ name }}</span>
    <span v-if="dir" class="lp-detail git-dir">{{ dir }}</span>
    <span v-if="status" class="git-status" :class="'st-' + statusKind">{{ status }}</span>
  </div>
</template>

<script setup lang="ts">
/**
 * omp.app.git.file-dN (a changed file, or a folder in tree view): a ListPanel row with
 * the file's icon, its name, its folder muted, and the git status letter in the
 * editor's git decoration colours (untracked ?, modified M, added A, deleted D, …).
 * omp keeps the list and its selection: a click selects, a double click opens.
 */
import { computed, nextTick, ref, watch } from 'vue';
import '../../components/CommandPanel/panel.css';
import FileIcon from '../../components/FileIcon.vue';
import type { TspNode } from '../doc';
import { useOmp } from '../context';
import { plainText } from '../format';

const props = defineProps<{ node: TspNode }>();
const ctx = useOmp();
const el = ref<HTMLElement>();
const p = computed(() => props.node.p);
const label = computed(() => plainText(p.value.label));
const depth = computed(() => Number(/-d(\d+)$/.exec(String(p.value.role))?.[1] || 0));
const name = computed(() => label.value.replace(/\/$/, '').split('/').pop() || label.value);
const dir = computed(() => {
  const parts = label.value.replace(/\/$/, '').split('/');
  return parts.length > 1 ? parts.slice(0, -1).join('/') : '';
});
const title = computed(() => plainText(p.value.title));
const status = computed(() => plainText(p.value.hint ?? p.value.value));
const isDir = computed(() => /\/$/.test(label.value) || /^(folder|dir)/i.test(title.value));
const statusKind = computed(() => {
  const t = title.value.toLowerCase();
  const s = status.value;
  if (t.startsWith('untracked') || s === '?') return 'untracked';
  if (t.startsWith('deleted') || s === 'D') return 'deleted';
  if (t.startsWith('added') || s === 'A') return 'added';
  if (t.startsWith('renamed') || s === 'R') return 'renamed';
  if (t.startsWith('conflict') || s === 'U' || s === '!') return 'conflict';
  return 'modified';
});
const list = computed(() => ctx.doc.get(props.node.parent));
const listId = computed(() => list.value?.id ?? props.node.id);
const selected = computed(() => list.value?.p.selected === props.node.id);
watch(selected, async (on) => {
  if (!on) return;
  await nextTick();
  try { el.value?.scrollIntoView({ block: 'nearest' }); } catch { /* detached */ }
});

function onClick(e: MouseEvent): void {
  const act = p.value.actions?.click;
  if (typeof act === 'string') { ctx.runAction(props.node, act, e, el.value); return; }
  ctx.event({ ev: selected.value ? 'activate' : 'select', id: listId.value, item: props.node.id });
  ctx.focusKeys();
}
function onHold(e: MouseEvent): void {
  const hold = p.value.actions?.hold;
  if (!Array.isArray(hold) || !hold.length) return;
  e.preventDefault();
  e.stopPropagation();
  ctx.showHold(props.node, hold, e.clientX, e.clientY);
}
</script>

<style scoped>
.git-file {
  font-size: 13px;
  line-height: 20px;
  white-space: nowrap;
  overflow: hidden;
}
.git-file:hover:not(.active) {
  background: var(--cs-fg-4);
}
.git-name {
  max-width: none;
  flex: 0 1 auto;
}
.git-dir {
  font-size: 12px;
}
.git-status {
  margin-left: auto;
  flex: none;
  width: 14px;
  text-align: center;
  font-size: 12px;
  font-weight: 600;
  font-family: var(--vscode-editor-font-family, monospace);
}
.st-untracked { color: var(--vscode-gitDecoration-untrackedResourceForeground, #73c991); }
.st-added { color: var(--vscode-gitDecoration-addedResourceForeground, #81b88b); }
.st-modified { color: var(--vscode-gitDecoration-modifiedResourceForeground, #e2c08d); }
.st-deleted { color: var(--vscode-gitDecoration-deletedResourceForeground, #c74e39); }
.st-renamed { color: var(--vscode-gitDecoration-renamedResourceForeground, #73c991); }
.st-conflict { color: var(--vscode-gitDecoration-conflictingResourceForeground, #e4676b); }
</style>
