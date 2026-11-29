<template>
  <div class="k-checklist" :class="'mode-' + (node.p.mode || 'full')">
    <template v-if="node.p.mode === 'hud'">
      <span class="codicon codicon-checklist hud-icon" />
      <span class="hud-label">To-dos</span>
      <span class="hud-count">{{ done }}/{{ items.length }}</span>
      <span v-if="active" class="codicon codicon-circle-large-filled hud-dot" />
      <span v-if="active" class="active">{{ active.text }}</span>
    </template>
    <template v-else>
      <div v-if="node.p.note" class="note">{{ node.p.note }}</div>
      <template v-for="(ph, i) in phases" :key="i">
        <div v-if="ph.title" class="ph">{{ ph.title }}</div>
        <div v-for="(it, j) in ph.items || []" :key="j" class="it" :class="'st-' + (it.status || 'pending')">
          <span class="codicon" :class="glyph(it.status)" />
          <span class="txt">{{ it.text }}</span>
        </div>
      </template>
    </template>
  </div>
</template>

<script setup lang="ts">
/** checklist: omp's todo list (the Claude UI TodoList look); mode hud is the one-line summary */
import { computed } from 'vue';
import type { TspNode } from '../doc';

const props = defineProps<{ node: TspNode }>();
const phases = computed<any[]>(() => props.node.p.phases || []);
const items = computed<any[]>(() => phases.value.flatMap((ph) => ph.items || []));
const done = computed(() => items.value.filter((it) => it.status === 'completed' || it.status === 'done').length);
const active = computed(() => items.value.find((it) => it.status === 'active' || it.status === 'in_progress'));
function glyph(s: unknown): string {
  if (s === 'completed' || s === 'done') return 'codicon-pass-filled';
  if (s === 'active' || s === 'in_progress') return 'codicon-circle-large-filled';
  if (s === 'abandoned' || s === 'aborted') return 'codicon-circle-slash';
  return 'codicon-circle-large-outline';
}
</script>

<style scoped>
.k-checklist {
  display: flex;
  flex-direction: column;
  gap: 2px;
  font-size: 13px;
  line-height: 20px;
}
/* hud: the one-line summary of the Claude UI's to-do list header */
.mode-hud {
  padding-left: 8px;
  flex-direction: row;
  align-items: center;
  gap: 6px;
  min-width: 0;
  font-size: 12px;
  line-height: 18px;
  color: var(--cs-fg-60);
}
.hud-icon {
  font-size: 13px;
}
.hud-icon,
.hud-label,
.hud-count,
.hud-dot {
  flex: none;
  white-space: nowrap;
}
.hud-label {
  font-weight: 500;
  color: var(--cs-fg-74);
}
.hud-count {
  color: var(--cs-fg-36);
  font-variant-numeric: tabular-nums;
}
.hud-dot {
  font-size: 8px;
  color: var(--vscode-textLink-foreground);
}
.active {
  color: var(--cs-fg-60);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.note {
  color: var(--cs-fg-52);
}
.ph {
  font-weight: 500;
  margin-top: 4px;
  color: var(--cs-fg-74);
}
.it {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 2px 4px;
}
.it .codicon {
  font-size: 14px;
  margin-top: 3px;
  color: var(--cs-fg-52);
}
.st-completed .txt, .st-done .txt {
  color: var(--cs-fg-52);
  text-decoration: line-through;
}
.st-active .codicon, .st-in_progress .codicon {
  color: var(--vscode-textLink-foreground);
}
</style>
