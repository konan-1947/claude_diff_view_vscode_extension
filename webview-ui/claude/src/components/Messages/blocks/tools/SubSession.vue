<template>
  <ToolMessageWrapper
    tool-icon="codicon-window"
    tool-name="Sub session"
    :tool-result="toolResult"
    :default-expanded="shouldExpand"
  >
    <template #icon>
      <img :src="agentIcon" class="agent-icon" alt="" aria-hidden="true" />
    </template>

    <template #main>
      <span class="tool-label">Sub session</span>
      <span v-if="title" class="description-text">{{ title }}</span>
      <span v-if="running" class="codicon codicon-loading codicon-modifier-spin running-icon"></span>
    </template>

    <!-- While it runs: where to find it (its own tab, under this one in Sessions) -->
    <template v-if="running" #preview>
      <div class="hint">Running in its own tab</div>
    </template>

    <template #expandable>
      <div v-if="prompt" class="section">
        <div class="section-header">Task</div>
        <div class="prompt">{{ prompt }}</div>
      </div>
      <div v-if="answerHtml && !toolResult?.is_error" class="section">
        <div class="section-header">Answer</div>
        <div class="answer" v-html="answerHtml"></div>
      </div>
      <ToolError :tool-result="toolResult" />
    </template>
  </ToolMessageWrapper>
</template>

<script setup lang="ts">
// session_spawn (the `tabs` MCP server of the extension, src/sessions/subSessions.ts): a sub
// session in its own Claude UI tab. The call lasts until that tab's first turn ends; its result
// is the sub session's final answer.
import { computed } from 'vue';
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import ToolMessageWrapper from './common/ToolMessageWrapper.vue';
import ToolError from './common/ToolError.vue';
import agentIcon from '../../../../../../../media/icons/view-diff.png';

interface Props {
  toolUse?: any;
  toolResult?: any;
  toolUseResult?: any;
}

const props = defineProps<Props>();

const title = computed(() => props.toolUse?.input?.title as string | undefined);
const prompt = computed(() => props.toolUse?.input?.prompt as string | undefined);
const running = computed(() => !props.toolResult && !props.toolUseResult);

/** The tool result's text: a string, or MCP content blocks. */
const answer = computed(() => {
  const content = props.toolResult?.content;
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content.filter((b: any) => b?.type === 'text').map((b: any) => String(b.text ?? '')).join('\n');
  }
  return '';
});
const answerHtml = computed(() => (answer.value ? DOMPurify.sanitize(marked.parse(answer.value, { async: false }) as string) : ''));

const shouldExpand = computed(() => !!props.toolResult?.is_error);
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

.description-text {
  font-size: 0.85em;
  color: color-mix(in srgb, var(--vscode-foreground) 85%, transparent);
}

.running-icon {
  font-size: 12px;
  opacity: 0.7;
  margin-left: auto;
}

.hint {
  color: var(--cs-fg-52);
}

.section {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 4px 0;
}

.section-header {
  font-size: 0.8em;
  color: var(--cs-fg-52);
}

.prompt {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  color: var(--cs-fg-74, var(--vscode-foreground));
}

.answer :deep(p) {
  margin: 0 0 6px;
}
</style>
