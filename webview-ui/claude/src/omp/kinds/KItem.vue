<template>
  <div
    ref="el"
    class="k-item"
    :class="{ sel: selected, off: !!p.disabled }"
    @click.stop="onClick"
    @dblclick.stop="ctx.event({ ev: 'activate', id: listId, item: node.id })"
    @contextmenu="onHold"
  >
    <OmpIcon v-if="p.icon" :name="p.icon" />
    <span class="lbl" :title="labelText || undefined"><Spans :value="p.label" /></span>
    <span v-if="p.detail" class="det"><Spans :value="p.detail" /></span>
    <span v-if="p.value" class="val"><Spans :value="p.value" /></span>
    <span v-if="p.hint" class="hint"><Spans :value="p.hint" /></span>
  </div>
</template>

<script setup lang="ts">
/** item: a row of a list; the list's p.selected marks it, a click selects (or runs its click action) */
import { computed, nextTick, ref, watch } from 'vue';
import Spans from '../Spans.vue';
import OmpIcon from '../OmpIcon.vue';
import type { TspNode } from '../doc';
import { useOmp } from '../context';
import { plainText } from '../format';

const props = defineProps<{ node: TspNode }>();
const ctx = useOmp();
const el = ref<HTMLElement>();
const p = computed(() => props.node.p);
const list = computed(() => ctx.doc.get(props.node.parent));
const listId = computed(() => list.value?.id ?? props.node.id);
const selected = computed(() => list.value?.p.selected === props.node.id);
/** the whole label on hover, for a row that cuts it (plan review's sections) */
const labelText = computed(() => plainText(p.value.label));

// arrow keys move the selection past the visible rows: keep it in view
watch(selected, async (on) => {
  if (!on) return;
  await nextTick();
  try { el.value?.scrollIntoView({ block: 'nearest' }); } catch { /* detached */ }
}, { immediate: true });

function onClick(e: MouseEvent): void {
  const act = p.value.actions?.click;
  if (typeof act === 'string') { ctx.runAction(props.node, act, e, el.value); return; }
  ctx.event({ ev: 'select', id: listId.value, item: props.node.id });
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
.k-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: var(--app-list-item-padding, 4px 8px);
  border-radius: var(--app-list-border-radius, 4px);
  cursor: pointer;
  white-space: nowrap;
  overflow: hidden;
  font-size: 13px;
  line-height: 20px;
  min-height: 20px;
}
.k-item:hover {
  background: var(--app-list-hover-background);
}
.k-item.sel {
  background: var(--app-list-active-background);
  color: var(--app-list-active-foreground);
}
.k-item.off {
  opacity: 0.5;
}
.lbl {
  flex: none;
}
.det {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  font-size: 12px;
  color: var(--cs-fg-52);
}
.sel .det {
  color: inherit;
  opacity: 0.75;
}
.val, .hint {
  flex: none;
  font-size: 11px;
  color: var(--cs-fg-52);
}
.hint {
  margin-left: auto;
  font-family: var(--vscode-editor-font-family, monospace);
}
</style>
