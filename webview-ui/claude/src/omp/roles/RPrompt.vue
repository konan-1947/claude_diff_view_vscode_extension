<template>
  <PromptFrame class="omp-prompt" :title="title">
    <template v-if="tag" #aside>{{ tag }}</template>
    <TspKids :node="node" :skip="headId" />
  </PromptFrame>
</template>

<script setup lang="ts">
/**
 * omp.ask.card / omp.editor.ask / omp.editor.ask.approval: a question or a tool
 * approval omp waits on, in the Claude UI's prompt frame (PromptFrame). Its option
 * lists look like PromptOptions (pointer, numbers); omp keeps the selection and the
 * keys, a click selects or picks as in omp.
 */
import { computed } from 'vue';
import PromptFrame from '../../components/Permission/PromptFrame.vue';
import TspKids from '../TspKids.vue';
import type { TspNode } from '../doc';
import { plainText } from '../format';
import { useOmp } from '../context';

const props = defineProps<{ node: TspNode }>();
const ctx = useOmp();
const kids = computed(() => props.node.c.map((c) => ctx.doc.get(c)).filter(Boolean) as TspNode[]);
// the head row (omp.ask.card.head) holds the tag ("ask"); the approval card its title
const head = computed(() => kids.value.find((k) => k.p.role === 'omp.ask.card.head' || k.p.role === 'omp.approval.title'));
const headId = computed(() => head.value?.id ?? null);
function textOf(n: TspNode | undefined): string {
  if (!n) return '';
  if (n.k === 'text' || n.k === 'shimmer') return plainText(n.p.spans || n.p.text);
  return n.c.map((c) => textOf(ctx.doc.get(c))).filter(Boolean).join(' ');
}
const title = computed(() => {
  if (head.value?.p.role === 'omp.approval.title') return textOf(head.value);
  return props.node.p.role === 'omp.editor.ask.approval' ? 'Allow this tool?' : 'Question';
});
const tag = computed(() => (head.value?.p.role === 'omp.ask.card.head' ? textOf(head.value) : ''));
</script>

<style scoped>
.omp-prompt {
  margin-bottom: 0;
  font-size: 13px;
  line-height: 20px;
}
.omp-prompt :deep([data-role='omp.ask.legend']) {
  font-weight: 500;
}
/* options: PromptOptions rows (pointer on the selected one, numbers) */
.omp-prompt :deep(.k-list) {
  counter-reset: po;
  gap: 0;
}
.omp-prompt :deep(.k-list > .k-item) {
  counter-increment: po;
  align-items: flex-start;
  gap: 6px;
  padding: 3px 6px;
  border-radius: 4px;
  color: var(--cs-fg-74);
  background: transparent;
  white-space: normal;
}
.omp-prompt :deep(.k-list > .k-item::before) {
  content: counter(po) '.';
  width: 24px;
  flex-shrink: 0;
  text-align: right;
  color: var(--cs-fg-36);
  font-size: 11px;
}
.omp-prompt :deep(.k-list > .k-item.sel) {
  background: var(--cs-fg-8);
  color: var(--cs-fg);
}
.omp-prompt :deep(.k-list > .k-item.sel::before) {
  content: '› ' counter(po) '.';
  color: var(--cs-fg);
}
.omp-prompt :deep(.k-item .det) {
  white-space: normal;
}
.omp-prompt :deep([data-role='omp.actions']) {
  justify-content: flex-end;
}
</style>
