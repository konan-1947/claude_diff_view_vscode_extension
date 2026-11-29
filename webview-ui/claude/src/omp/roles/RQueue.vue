<template>
  <div class="omp-queue">
    <div v-for="item in items" :key="item.id" class="q-item" :title="plainText(item.p.title)">
      <span class="codicon codicon-reply q-icon" />
      <span class="q-text">{{ textOf(item) }}</span>
      <button v-if="editOf(item)" type="button" class="q-edit" :title="plainText(editOf(item)!.p.title)" @click.stop="runEdit(item, $event)">
        <span class="codicon codicon-edit" />
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
/** omp.queue: messages waiting for the turn (steering, follow-ups), in the Claude UI queue's frame; Edit is omp's */
import { computed } from 'vue';
import type { TspNode } from '../doc';
import { plainText } from '../format';
import { useOmp } from '../context';

const props = defineProps<{ node: TspNode }>();
const ctx = useOmp();
const items = computed(() => props.node.c.map((c) => ctx.doc.get(c)).filter((n): n is TspNode => !!n && n.p.role === 'omp.queue.item'));
function kidsOf(n: TspNode): TspNode[] {
  return n.c.map((c) => ctx.doc.get(c)).filter(Boolean) as TspNode[];
}
function textOf(n: TspNode): string {
  const t = kidsOf(n).find((k) => k.k === 'text');
  return t ? plainText(t.p.spans || t.p.text) : '';
}
function editOf(n: TspNode): TspNode | undefined {
  return kidsOf(n).find((k) => k.p.role === 'omp.queue.edit');
}
function runEdit(n: TspNode, e: MouseEvent): void {
  const ed = editOf(n);
  const act = ed?.p.actions?.click;
  if (ed && typeof act === 'string') ctx.runAction(ed, act, e);
}
</script>

<style scoped>
.omp-queue {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin-bottom: 4px;
  padding: 4px 6px;
  border: 1px solid var(--cs-fg-12);
  border-radius: var(--cs-radius-lg);
  background: var(--vscode-editor-background);
  font-size: 12px;
  line-height: 20px;
}
.q-item {
  display: flex;
  align-items: center;
  gap: 6px;
  color: var(--cs-fg-74);
  min-width: 0;
}
.q-icon {
  font-size: 12px;
  color: var(--cs-fg-36);
}
.q-text {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.q-edit {
  border: none;
  background: transparent;
  color: var(--cs-fg-52);
  border-radius: 4px;
  cursor: pointer;
  padding: 0 3px;
  opacity: 0;
}
.q-item:hover .q-edit {
  opacity: 1;
}
.q-edit:hover {
  background: var(--cs-fg-8);
  color: var(--vscode-foreground);
}
</style>
