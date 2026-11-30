<template>
  <div class="omp-tool" :class="{ 'is-claude': !!props2 }" @contextmenu="onHold">
    <Bash v-if="props2?.kind === 'bash'" :tool-use="props2.toolUse" :tool-result="props2.toolResult" :live-output="props2.liveOutput" :expanded="props2.expanded" />
    <Edit v-else-if="props2?.kind === 'edit'" :tool-use="props2.toolUse" :tool-result="props2.toolResult" :tool-use-result="props2.toolUseResult" :context="toolContext" />
    <Write v-else-if="props2?.kind === 'write'" :tool-use="props2.toolUse" :tool-result="props2.toolResult" :context="toolContext" />
    <Read v-else-if="props2?.kind === 'read'" :tool-use="props2.toolUse" :tool-result="props2.toolResult" :context="toolContext" />
    <TodoWrite v-else-if="props2?.kind === 'todo'" :tool-use="props2.toolUse" :tool-result="props2.toolResult" />
    <REPL v-else-if="props2?.kind === 'eval'" :tool-use="props2.toolUse" :tool-result="props2.toolResult" :live-output="props2.liveOutput" />
    <KAgent v-else-if="soleAgent" :node="soleAgent" :parent="node" />
    <KTool v-else :node="node" />
  </div>
</template>

<script setup lang="ts">
/**
 * kind tool: Bash / Edit / Write / Read / Todo calls drawn by the Claude UI's own tool
 * components (adapters/tools.ts builds their props from omp's card); any other tool
 * (ask, wait, …) is the generic Claude-styled card (KTool); eval is the REPL card; a task with one
 * subagent is that agent's Agent card (KAgent).
 */
import { computed } from 'vue';
import Bash from '../../components/Messages/blocks/tools/Bash.vue';
import Edit from '../../components/Messages/blocks/tools/Edit.vue';
import Write from '../../components/Messages/blocks/tools/Write.vue';
import Read from '../../components/Messages/blocks/tools/Read.vue';
import TodoWrite from '../../components/Messages/blocks/tools/TodoWrite.vue';
import REPL from '../../components/Messages/blocks/tools/REPL.vue';
import KTool from '../kinds/KTool.vue';
import KAgent from '../kinds/KAgent.vue';
import type { TspNode } from '../doc';
import { toolProps } from '../adapters/tools';
import { useOmp } from '../context';
import { ompToolContext } from '../toolContext';

const props = defineProps<{ node: TspNode }>();
const ctx = useOmp();
const toolContext = ompToolContext(ctx);
const props2 = computed(() => toolProps(ctx.doc, props.node));
// a task that runs one subagent: that agent's card (Task.vue's look) stands for the task
const soleAgent = computed(() => {
  if (props2.value || props.node.p.name !== 'task') return undefined;
  const agents = props.node.c.map((id) => ctx.doc.get(id)).filter((n) => n?.k === 'agent');
  return agents.length === 1 ? agents[0] : undefined;
});

function onHold(e: MouseEvent): void {
  const hold = props.node.p.actions?.hold;
  if (!Array.isArray(hold) || !hold.length) return;
  e.preventDefault();
  e.stopPropagation();
  ctx.showHold(props.node, hold, e.clientX, e.clientY);
}
</script>

<style scoped>
.omp-tool {
  min-width: 0;
}
.omp-tool :deep(.tool-message-wrapper.is-card) {
  margin: 0;
}
</style>
