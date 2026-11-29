<template>
  <div class="effort-dropdown">
    <div class="codicon codicon-dashboard effort-icon" />
    <span class="dropdown-label">{{ label }}</span>
    <div class="codicon codicon-chevron-down chevron-icon" />
  </div>
</template>

<script setup lang="ts">
/** omp.composer.effort: the Claude UI effort trigger; a click is omp's (cycles the thinking level) */
import { computed } from 'vue';
import type { TspNode } from '../doc';
import { plainText } from '../format';
import { useOmp } from '../context';

const props = defineProps<{ node: TspNode }>();
const ctx = useOmp();
const label = computed(() => {
  const kids = props.node.c.map((c) => ctx.doc.get(c));
  const text = kids.find((n) => n && n.k === 'text');
  if (text) return plainText(text.p.spans || text.p.text);
  const glyph = kids.find((n) => n && n.k === 'effort');
  return glyph ? String(glyph.p.level || '') : '';
});
</script>

<style scoped>
.effort-dropdown {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 12px;
  line-height: 16.8px;
  padding: 2px 6px;
  border-radius: 23px;
  cursor: pointer;
  user-select: none;
  flex-shrink: 0;
  transition: background-color 0.2s ease;
}
.effort-dropdown:hover {
  background-color: var(--vscode-inputOption-hoverBackground);
}
.effort-icon {
  font-size: 13px;
  opacity: 0.8;
}
.dropdown-label {
  opacity: 0.8;
  white-space: nowrap;
  text-transform: capitalize;
}
.chevron-icon {
  font-size: 9px;
  opacity: 0.5;
}
@container (max-width: 340px) {
  .dropdown-label { display: none; }
}
</style>
