<template>
  <ToolMessageWrapper :tool-icon="'codicon-' + icon" :tool-name="title" :tool-result="result">
    <template v-if="running" #icon><span class="codicon codicon-loading codicon-modifier-spin" /></template>
    <template #main>
      <span class="tool-label">{{ title }}</span>
      <a v-if="target && href" class="tool-target tsp-link" :data-href="href" :title="hrefTitle">{{ target }}</a>
      <span v-else-if="target" class="tool-target">{{ target }}</span>
      <span v-if="intent" class="tool-intent">{{ intent }}</span>
      <Badge v-for="(b, i) in badges" :key="i" variant="subtle">{{ b }}</Badge>
      <span v-for="(m, i) in meta" :key="'m' + i" class="tool-meta">{{ m }}</span>
      <span v-if="took" class="tool-meta">{{ took }}</span>
    </template>
    <template v-if="node.c.length" #expandable>
      <div class="tool-body">
        <TspKids :node="node" />
      </div>
    </template>
  </ToolMessageWrapper>
</template>

<script setup lang="ts">
/**
 * tool: a tool call as the Claude UI's tool card (ToolMessageWrapper): icon, title,
 * target (a link when omp gives href), intent, meta, time; its children open below.
 */
import { computed } from 'vue';
import ToolMessageWrapper from '../../components/Messages/blocks/tools/common/ToolMessageWrapper.vue';
import Badge from '../../components/Common/Badge.vue';
import TspKids from '../TspKids.vue';
import type { TspNode } from '../doc';
import { codiconOf, fmtElapsed, plainText } from '../format';

const props = defineProps<{ node: TspNode }>();
const p = computed(() => props.node.p);

const ICON_BY_NAME: Record<string, string> = {
  bash: 'terminal', read: 'eye', write: 'new-file', edit: 'edit', eval: 'debug-console', task: 'hubot',
  todo: 'checklist', ask: 'question', wait: 'watch', grep: 'search', find: 'search', glob: 'search',
  fetch: 'globe', web_search: 'globe', context: 'pie-chart',
};
const icon = computed(() => ICON_BY_NAME[String(p.value.name || '')] || codiconOf(p.value.icon || p.value.name) || 'tools');
const title = computed(() => plainText(p.value.title || p.value.name || 'Tool'));
const target = computed(() => {
  const t = p.value.command && p.value.command !== '…' ? p.value.command : p.value.target;
  return t && t !== '…' ? plainText(t) : '';
});
// href (file:// of the edited file): the target opens it, at the line of a path:N target
const href = computed(() => {
  if (typeof p.value.href !== 'string' || !p.value.href) return '';
  const line = /:(\d+)(?:-\d+)?$/.exec(String(p.value.target || ''));
  return p.value.href + (line ? '#L' + line[1] : '');
});
const hrefTitle = computed(() => String(p.value.href || '').replace(/^file:\/\//, ''));
const intent = computed(() => (p.value.intent && plainText(p.value.intent) !== target.value ? plainText(p.value.intent) : ''));
const badges = computed(() => (Array.isArray(p.value.badges) ? p.value.badges.map((b: any) => plainText(b?.text || b?.label || b)) : []));
const meta = computed(() => (Array.isArray(p.value.meta) ? p.value.meta.map(plainText) : []));
const took = computed(() => {
  const t = Number(p.value.took);
  if (!t) return '';
  return t < 1000 ? Math.round(t) + 'ms' : fmtElapsed(t);
});
const running = computed(() => p.value.status === 'running' || p.value.status === 'pending');
const result = computed(() => (p.value.status === 'error' || p.value.status === 'failed' ? { is_error: true, content: '' } : undefined));
</script>

<style scoped>
.tool-label {
  font-weight: 500;
  color: var(--vscode-foreground);
  flex-shrink: 0;
}
.tool-target {
  color: var(--cs-fg-60);
}
a.tool-target {
  cursor: pointer;
  text-decoration: none;
}
a.tool-target:hover {
  color: var(--vscode-textLink-foreground);
  text-decoration: underline;
}
.tool-intent {
  color: var(--cs-fg-36);
  font-size: 12px;
}
.tool-meta {
  color: var(--cs-fg-36);
  font-size: 12px;
  flex-shrink: 0;
}
.tool-body {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}
</style>
