<template>
  <Dropdown
    v-if="pos"
    :is-visible="true"
    :position="pos"
    :fit-content="!isFiles"
    :width="isFiles ? Math.min(320, pos.width) : undefined"
    :max-width="pos.width"
    :min-width="Math.min(320, pos.width)"
    :should-auto-focus="false"
    :close-on-click-outside="false"
    :selected-index="selectedIndex"
    :offset-y="6"
    :offset-x="0"
    prefer-placement="above"
    class="omp-complete"
  >
    <template #content>
      <template v-if="items.length">
        <DropdownItem
          v-for="(it, index) in items"
          :key="it.id"
          :item="it"
          :index="index"
          :is-selected="it.id === selectedId"
          :stacked="!isFiles"
          :clamp-detail="!isFiles"
          @click="pick(it.id)"
        >
          <template v-if="isFiles" #icon>
            <FileIcon :file-name="it.label" :is-directory="it.data.dir" :folder-path="it.label" :size="16" />
          </template>
        </DropdownItem>
      </template>
      <div v-else class="px-2 py-1 text-xs opacity-60">{{ emptyText }}</div>
    </template>
  </Dropdown>
</template>

<script setup lang="ts">
/**
 * omp.autocomplete (overlay anchored at the input's caret): omp's slash / @ completion
 * drawn as the Claude UI's completion menu (Dropdown + DropdownItem, the same props
 * ChatInputBox gives it), opening above the input box. omp keeps the list, the
 * selection (arrow keys go to the PTY) and the filtering; a click activates the item
 * (omp inserts it, as Tab / Enter would).
 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { Dropdown, DropdownItem } from '../../components/Dropdown';
import FileIcon from '../../components/FileIcon.vue';
import type { TspNode } from '../doc';
import { useOmp } from '../context';
import { codiconOf, plainText } from '../format';

const props = defineProps<{ node: TspNode }>();
const ctx = useOmp();

function findList(n: TspNode | undefined): TspNode | undefined {
  if (!n) return undefined;
  if (n.k === 'list') return n;
  for (const id of n.c) {
    const hit = findList(ctx.doc.get(id));
    if (hit) return hit;
  }
  return undefined;
}
const list = computed(() => findList(props.node));
const selectedId = computed(() => String(list.value?.p.selected ?? ''));

/** text in the input: "/…" lists commands, "@…" files */
const inputText = computed(() => {
  const caret = props.node.p.anchor?.caret;
  return String((caret && ctx.doc.get(caret)?.p.text) || '');
});
const isSlash = computed(() => /^\s*\//.test(inputText.value));

const items = computed(() => (list.value?.c ?? []).map((id) => ctx.doc.get(id)).filter((n): n is TspNode => !!n && !n.p.hidden).map((n) => {
  const label = plainText(n.p.label);
  const icon = String(n.p.icon || '');
  return {
    id: n.id,
    type: isSlash.value ? 'command' : 'item',
    label: isSlash.value && !label.startsWith('/') ? '/' + label : label,
    detail: plainText(n.p.detail) || undefined,
    hint: plainText(n.p.value) || undefined,
    icon: isFiles.value ? undefined : 'codicon-' + (codiconOf(icon) || 'symbol-method'),
    disabled: !!n.p.disabled,
    data: { dir: icon === 'folder' || /\/$/.test(label) },
  };
}));
// @ completion: every row a file or folder, drawn with file icons like the Claude UI's
const isFiles = computed(() => {
  const rows = (list.value?.c ?? []).map((id) => ctx.doc.get(id));
  return !isSlash.value && rows.length > 0 && rows.every((n) => n && (n.p.icon === 'file' || n.p.icon === 'folder'));
});
const selectedIndex = computed(() => items.value.findIndex((it) => it.id === selectedId.value));
const emptyText = computed(() => plainText(list.value?.p.empty) || 'No matches');

// anchored above the input box, never wider than it: its left edge and at most its width
const pos = ref<{ top: number; left: number; width: number; height: number } | null>(null);
let ro: ResizeObserver | undefined;
function measure(): void {
  const box = document.querySelector('.omp-dock .full-input-box') as HTMLElement | null;
  if (!box) { pos.value = null; return; }
  const r = box.getBoundingClientRect();
  const next = { top: r.top, left: r.left, width: r.width, height: 0 };
  const cur = pos.value;
  if (!cur || cur.top !== next.top || cur.left !== next.left || cur.width !== next.width) pos.value = next;
}
onMounted(() => {
  measure();
  const box = document.querySelector('.omp-dock .full-input-box');
  ro = new ResizeObserver(measure);
  if (box) ro.observe(box);
  ro.observe(document.documentElement);
  window.addEventListener('resize', measure);
});
onBeforeUnmount(() => {
  ro?.disconnect();
  window.removeEventListener('resize', measure);
});

function pick(id: string): void {
  const l = list.value;
  if (!l) return;
  ctx.event({ ev: 'activate', id: l.id, item: id });
  ctx.focusKeys();
}
</script>
