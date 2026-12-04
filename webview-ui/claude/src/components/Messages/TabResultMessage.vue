<template>
  <div class="tab-result" :class="{ open }">
    <button class="tab-result-head" type="button" @click="open = !open">
      <span class="codicon codicon-chevron-right chevron"></span>
      <span class="label">{{ heading }}</span>
      <span class="from">{{ block?.from }}</span>
    </button>
    <div v-if="open" class="tab-result-body" v-html="html"></div>
  </div>
</template>

<script setup lang="ts">
// Another tab's result, sent here by the extension from the Sessions list (src/sessions/tabLinks.ts):
// drawn as a block of its own, not as a message the user typed.
import { computed, ref } from 'vue';
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import type { Message } from '../../models/Message';
import type { TabResultBlock } from '../../models/ContentBlock';

interface Props {
  message: Message;
  context?: any; // passed by MessageRenderer; declared so it is not rendered into the DOM
}

const props = defineProps<Props>();
const open = ref(false);

const block = computed<TabResultBlock | null>(() => {
  const content = props.message.message.content;
  if (Array.isArray(content) && content.length === 1 && content[0].content.type === 'tab_result') {
    return content[0].content as TabResultBlock;
  }
  return null;
});

const heading = computed(() => (block.value?.reason === 'watch' ? 'Finished, result from'
  : block.value?.reason === 'call' ? 'Sub session calls, from' : 'Result from'));
const html = computed(() => (block.value ? DOMPurify.sanitize(marked.parse(block.value.text, { async: false }) as string) : ''));
</script>

<style scoped>
.tab-result {
  margin: 4px 12px 12px;
  border-radius: 6px;
  background: color-mix(in srgb, var(--vscode-foreground) 5%, transparent);
  overflow: hidden;
}

.tab-result-head {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  padding: 6px 10px;
  border: 0;
  background: transparent;
  color: var(--vscode-foreground);
  font: inherit;
  font-size: 0.9em;
  text-align: left;
  cursor: pointer;
}

.tab-result-head:hover {
  background: color-mix(in srgb, var(--vscode-foreground) 8%, transparent);
}

.chevron {
  font-size: 12px;
  opacity: 0.7;
  transition: transform 100ms ease;
}

.open .chevron {
  transform: rotate(90deg);
}

.label {
  color: color-mix(in srgb, var(--vscode-foreground) 66%, transparent);
}

.from {
  font-weight: 600;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tab-result-body {
  padding: 4px 12px 10px 28px;
  font-size: 0.95em;
  overflow-wrap: anywhere;
}
</style>
