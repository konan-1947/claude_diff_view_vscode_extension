<template>
  <ToolMessageWrapper tool-icon="codicon-hubot" tool-name="Agent" :tool-result="result" :title="hover || undefined">
    <template #icon>
      <img :src="agentIcon" class="agent-icon" alt="" aria-hidden="true" />
    </template>
    <template #main>
      <span class="tool-label">Agent</span>
      <span v-if="p.agent" class="agent-badge">{{ p.agent }}</span>
      <span class="description-text">{{ description }}</span>
      <span v-for="(b, i) in badges" :key="i" class="bg-badge">{{ b }}</span>
      <span v-if="running" class="codicon codicon-loading codicon-modifier-spin running-icon" />
    </template>
    <template v-if="status" #preview>
      <SubagentStatusLine :status="status" :failed="failed" />
    </template>
    <template v-if="node.c.length || p.task || model" #expandable>
      <div v-if="model || thinking" class="agent-meta">
        <span v-if="name">{{ name }}</span>
        <span v-if="model">{{ model }}</span>
        <span v-if="thinking">{{ thinking }} thinking</span>
        <span v-if="p.stats?.contextLabel">{{ p.stats.contextLabel }}</span>
        <span v-if="cost">{{ cost }}</span>
      </div>
      <div class="tool-body"><TspKids :node="node" /></div>
      <SubagentStatusLine v-if="status" :status="status" :failed="failed" class="agent-foot" />
    </template>
  </ToolMessageWrapper>
</template>

<script setup lang="ts">
/**
 * agent: a subagent run, drawn as the Claude UI's Agent card (Task.vue): its icon,
 * "Agent", the agent type as the orange badge, the description, a spinner while it
 * runs, and the CLI-style status line under it (`Bash(ls)   3 tool uses   13k tokens   8s`).
 * omp's extra facts (name, model, thinking, context, cost) open with the card.
 * `parent`: the task tool card holding it, whose intent / badges / time it shows
 * when it is the task's only agent (the task card itself is not drawn then).
 */
import { computed } from 'vue';
import ToolMessageWrapper from '../../components/Messages/blocks/tools/common/ToolMessageWrapper.vue';
import SubagentStatusLine from '../../components/Messages/SubagentStatusLine.vue';
import agentIcon from '../../../../../media/icons/view-diff.png';
import TspKids from '../TspKids.vue';
import type { TspNode } from '../doc';
import { compactNumber, fmtElapsed, plainText } from '../format';

const props = defineProps<{ node: TspNode; parent?: TspNode }>();
const p = computed(() => props.node.p);
const name = computed(() => String(p.value.name || ''));
const description = computed(() => plainText(props.parent?.p.intent) || plainText(p.value.intent) || firstLine(p.value.task) || name.value);
function firstLine(v: unknown): string {
  return plainText(v).replace(/^#.*?\n/, '').split('\n').find((l) => l.trim())?.trim().slice(0, 120) ?? '';
}
const badges = computed(() => {
  const own = Array.isArray(p.value.badges) ? p.value.badges : [];
  const up = Array.isArray(props.parent?.p.badges) ? props.parent!.p.badges : [];
  return [...new Set([...up, ...own].map((b: any) => plainText(b?.text || b?.label || b)).filter(Boolean))];
});
const model = computed(() => plainText(p.value.model));
// thinking: a theme token such as "thinkingLow"
const thinking = computed(() => (typeof p.value.thinking === 'string' ? p.value.thinking.replace(/^thinking/, '').toLowerCase() : ''));
const cost = computed(() => {
  const c = Number(p.value.stats?.cost);
  return c ? '$' + (c < 0.01 ? c.toFixed(4) : c.toFixed(2)) : '';
});
const hover = computed(() => (p.value.hovercard?.p ? plainText(p.value.hovercard.p.text || p.value.hovercard.p.spans) : ''));
const running = computed(() => p.value.status === 'running' || p.value.status === 'pending' || p.value.status === 'active');
const failed = computed(() => p.value.status === 'error' || p.value.status === 'failed');
const result = computed(() => (failed.value ? { is_error: true, content: '' } : undefined));

const status = computed(() => {
  const st = p.value.stats && typeof p.value.stats === 'object' ? p.value.stats : {};
  const took = Number(st.took || props.parent?.p.took || 0);
  const stats = [
    st.tools ? st.tools + (st.tools === 1 ? ' tool use' : ' tool uses') : '',
    st.tokens ? compactNumber(Number(st.tokens)) + ' tokens' : '',
    took >= 1000 ? fmtElapsed(took) : '',
  ].filter(Boolean).join('   ');
  const retry = p.value.retry ? plainText(p.value.retry.text || p.value.retry.label || 'Retrying') : '';
  if (running.value) {
    const t = p.value.tool;
    return {
      what: retry || (t?.name ? String(t.name) : 'Working…'),
      detail: !retry && t ? plainText(t.intent || t.target || t.args) : '',
      isCode: false,
      stats,
    };
  }
  const what = failed.value ? 'Failed' : p.value.status === 'aborted' || p.value.status === 'stopped' ? 'Stopped' : 'Done';
  return { what, detail: '', isCode: false, stats };
});
</script>

<style scoped>
.tool-label {
  font-weight: 500;
  color: var(--vscode-foreground);
  font-size: 0.9em;
}
.agent-icon {
  display: block;
  height: 14px;
  width: auto;
}
.agent-badge {
  display: inline-flex;
  align-items: center;
  color: var(--vscode-charts-orange);
  font-size: 0.75em;
  font-weight: 600;
}
.description-text {
  font-size: 0.85em;
  color: color-mix(in srgb, var(--vscode-foreground) 85%, transparent);
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.bg-badge {
  background-color: color-mix(in srgb, var(--vscode-charts-blue) 20%, transparent);
  color: var(--vscode-charts-blue);
  padding: 2px 6px;
  border-radius: 3px;
  font-size: 0.75em;
  font-weight: 500;
  flex-shrink: 0;
}
.running-icon {
  font-size: 12px;
  opacity: 0.7;
  margin-left: auto;
}
.agent-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 0 14px;
  font-size: 12px;
  color: var(--cs-fg-52);
  margin-bottom: 6px;
}
.tool-body {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.agent-foot {
  margin-top: 6px;
}
</style>
