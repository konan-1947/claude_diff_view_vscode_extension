<template>
  <div class="model-dropdown">
    <span class="dropdown-label">{{ label }}</span>
    <div class="codicon codicon-chevron-down chevron-icon" />
  </div>
</template>

<script setup lang="ts">
/** omp.composer.model: the Claude UI model picker's trigger; a click opens omp's model picker */
import { computed } from 'vue';
import type { TspNode } from '../doc';
import { plainText } from '../format';
import { useOmp } from '../context';

const props = defineProps<{ node: TspNode }>();
const ctx = useOmp();
const label = computed(() => {
  const name = props.node.c.map((c) => ctx.doc.get(c)).find((n) => n && (n.k === 'text' || n.k === 'shimmer'));
  return name ? plainText(name.p.spans || name.p.text) : 'Model';
});
</script>

<style scoped>
.model-dropdown {
  display: flex;
  gap: 4px;
  font-size: 12px;
  align-items: center;
  line-height: 16.8px;
  min-width: 0;
  max-width: 100%;
  padding: 2px 6px 2px 8px;
  border-radius: 23px;
  cursor: pointer;
  overflow: hidden;
  transition: background-color 0.2s ease;
  user-select: none;
}
.model-dropdown:hover {
  background-color: var(--vscode-inputOption-hoverBackground);
}
.dropdown-label {
  opacity: 0.8;
  max-width: 180px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  min-width: 0;
}
.chevron-icon {
  font-size: 9px;
  flex-shrink: 0;
  opacity: 0.5;
  color: var(--vscode-foreground);
}
</style>
