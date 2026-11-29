<template>
  <div class="k-card" :class="[node.k === 'section' ? 'is-section' : 'is-card', { collapsed: !!p.collapsed }]">
    <div
      v-if="p.head"
      class="k-card-head"
      :class="{ 'is-toggle': toggles }"
      @click="toggles && onToggle($event)"
    >
      <OmpIcon v-if="p.icon" :name="p.icon" />
      <TspNode v-if="headChild" :id="headChild" />
      <Spans v-else :value="p.head" />
      <span v-if="st.icon" class="codicon" :class="['codicon-' + st.icon, st.spin && 'codicon-modifier-spin', 'tone-' + st.tone]" />
      <span v-if="toggles" class="codicon codicon-chevron-right k-chev" :class="{ open: !p.collapsed }" />
    </div>
    <div v-show="!p.collapsed" class="k-card-body" :style="body">
      <TspKids :node="node" :skip="headChild" />
    </div>
  </div>
</template>

<script setup lang="ts">
/** card / section / message: a framed group; head is spans or the id of a child drawn as the header */
import { computed } from 'vue';
import TspNode from '../TspNode.vue';
import TspKids from '../TspKids.vue';
import Spans from '../Spans.vue';
import OmpIcon from '../OmpIcon.vue';
import type { TspNode as Node } from '../doc';
import { GAP, statusIcon } from '../format';
import { useOmp } from '../context';

const props = defineProps<{ node: Node }>();
const ctx = useOmp();
const p = computed(() => props.node.p);
const headChild = computed(() => (typeof p.value.head === 'string' && props.node.c.includes(p.value.head) ? p.value.head : null));
const toggles = computed(() => !!p.value.collapsible || props.node.k === 'section');
const st = computed(() => statusIcon(p.value.status));
const body = computed(() => ({ gap: GAP[p.value.gap] ?? '4px' }));

function onToggle(e: MouseEvent): void {
  e.stopPropagation();
  ctx.toggle(props.node);
}
</script>

<style scoped>
.k-card {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.is-card {
  border: 1px solid var(--cs-fg-12);
  border-radius: var(--cs-radius-lg);
  background: var(--vscode-editor-background);
  padding: 8px 10px;
}
.k-card-head {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  line-height: 22px;
  color: var(--cs-fg-74);
  min-width: 0;
}
.is-card > .k-card-head {
  font-weight: 500;
  color: var(--vscode-foreground);
  margin-bottom: 4px;
}
.is-card.collapsed > .k-card-head {
  margin-bottom: 0;
}
.is-toggle {
  cursor: pointer;
  user-select: none;
}
.is-toggle:hover {
  color: var(--vscode-foreground);
}
.k-chev {
  font-size: 12px;
  opacity: 0;
  transition: transform var(--cs-duration) ease, opacity var(--cs-duration) ease;
}
.is-toggle:hover .k-chev {
  opacity: 0.6;
}
.k-chev.open {
  transform: rotate(90deg);
}
.k-card-body {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
</style>
