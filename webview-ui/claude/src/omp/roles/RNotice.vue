<template>
  <LLMErrorBlock v-if="plain && isError" :block="(block as any)" class="omp-notice" />
  <NoticeBlock v-else-if="plain" :block="(block as any)" class="omp-notice" :class="'tone-' + tone" />
  <div v-else class="omp-notice-rich" :class="'tone-' + tone">
    <TspKids :node="node" />
  </div>
</template>

<script setup lang="ts">
/**
 * omp.notice.* / omp.error (a row: an icon, then the text): the Claude UI's notice
 * line between turns (NoticeBlock), or its error line (LLMErrorBlock) for an error.
 * A notice holding links or more than icon + text keeps its children (still centred,
 * in the notice's colours), so nothing it offers is lost.
 */
import { computed } from 'vue';
import NoticeBlock from '../../components/Messages/blocks/NoticeBlock.vue';
import LLMErrorBlock from '../../components/Messages/blocks/LLMErrorBlock.vue';
import TspKids from '../TspKids.vue';
import type { TspNode } from '../doc';
import { useOmp } from '../context';
import { codiconOf, plainText } from '../format';

const props = defineProps<{ node: TspNode }>();
const ctx = useOmp();
const kids = computed(() => props.node.c.map((id) => ctx.doc.get(id)).filter((n): n is TspNode => !!n && !n.p.hidden));
const icon = computed(() => kids.value.find((n) => n.k === 'icon'));
const texts = computed(() => kids.value.filter((n) => n !== icon.value));
const tone = computed(() => String(props.node.p.tone || (String(props.node.p.role).includes('error') ? 'error' : 'info')));
const isError = computed(() => tone.value === 'error' || tone.value === 'danger');
function hasLink(v: unknown): boolean {
  return Array.isArray(v) && v.some((s: any) => s && typeof s === 'object' && s.href);
}
// only icon + text (no links, buttons or actions): the Claude UI's one-line notice
const plain = computed(() => texts.value.length > 0
  && texts.value.every((n) => (n.k === 'text' || n.k === 'md') && !n.c.length && !hasLink(n.p.spans) && !n.p.actions)
  && !props.node.p.actions);
const block = computed(() => ({
  type: 'notice',
  icon: codiconOf(icon.value?.p.name) || (isError.value ? 'error' : tone.value === 'warning' ? 'warning' : 'info'),
  message: texts.value.map((n) => plainText(n.p.spans ?? n.p.text)).join(' '),
}));
</script>

<style scoped>
/* a long notice wraps beside its icon (the hairlines give way) */
.omp-notice :deep(.notice-message),
.omp-notice :deep(.llm-error-message) {
  min-width: 0;
  overflow-wrap: anywhere;
}
.omp-notice.tone-warning :deep(.codicon) {
  color: var(--vscode-editorWarning-foreground, #cca700);
}
.omp-notice-rich {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 2px 0;
  font-size: 12px;
  color: color-mix(in srgb, var(--vscode-foreground) 65%, transparent);
}
.omp-notice-rich.tone-error {
  color: color-mix(in srgb, var(--vscode-errorForeground, #f48771) 85%, transparent);
}
</style>
