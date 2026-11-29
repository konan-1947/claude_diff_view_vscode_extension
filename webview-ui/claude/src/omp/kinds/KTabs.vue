<template>
  <div class="k-tabs" :class="node.p.variant ? 'v-' + node.p.variant : ''">
    <button
      v-for="it in node.p.items || []"
      :key="it.id"
      type="button"
      class="k-tab"
      :class="{ on: it.id === node.p.active }"
      @click.stop="ctx.event({ ev: 'select', id: node.id, item: it.id })"
    >{{ plainText(it.label) }}</button>
  </div>
</template>

<script setup lang="ts">
import type { TspNode } from '../doc';
import { plainText } from '../format';
import { useOmp } from '../context';

defineProps<{ node: TspNode }>();
const ctx = useOmp();
</script>

<style scoped>
.k-tabs {
  display: inline-flex;
  flex-wrap: wrap;
  align-self: flex-start;
  max-width: 100%;
  gap: 2px;
  padding: 2px;
  border-radius: 8px;
  background: var(--cs-fg-8);
}
.k-tab {
  border: 0;
  background: transparent;
  color: var(--cs-fg-66);
  padding: 2px 10px;
  border-radius: 6px;
  cursor: pointer;
  font: inherit;
  font-size: 12px;
  line-height: 18px;
}
.k-tab:hover {
  color: var(--vscode-foreground);
}
.k-tab.on {
  background: var(--vscode-editor-background);
  color: var(--vscode-foreground);
  box-shadow: 0 0 0 1px var(--cs-fg-12);
}
.v-underline {
  background: none;
  padding: 0;
  gap: 12px;
}
.v-underline .k-tab {
  border-radius: 0;
  padding: 2px 0;
}
.v-underline .k-tab.on {
  background: none;
  box-shadow: inset 0 -2px 0 var(--vscode-focusBorder);
}
</style>
