<template>
  <span class="k-meter" :class="node.p.size ? 'sz-' + node.p.size : ''">
    <span class="bar">
      <template v-if="parts.length">
        <span
          v-for="(part, i) in parts"
          :key="i"
          class="part"
          :class="['tk-' + (part.token || 'accent'), { hatch: part.hatch }]"
          :style="{ width: Math.max(0, Number(part.value) || 0) * 100 + '%' }"
          :title="part.label ? plainText(part.label) : undefined"
        />
      </template>
      <span v-else class="fill" :class="level" :style="{ width: value * 100 + '%' }" />
      <span
        v-for="(mk, i) in marks"
        :key="'m' + i"
        class="mark"
        :style="{ left: Math.max(0, Math.min(1, Number(mk.at) || 0)) * 100 + '%' }"
        :title="mk.title ? plainText(mk.title) : undefined"
      />
    </span>
    <span v-if="node.p.label" class="lbl"><Spans :value="node.p.label" /></span>
    <span v-if="node.p.total" class="lbl tot">/ {{ plainText(node.p.total) }}</span>
  </span>
</template>

<script setup lang="ts">
/** meter / progress: a bar (or one segment per category in parts), with marks such as the auto-compact point */
import { computed } from 'vue';
import Spans from '../Spans.vue';
import type { TspNode } from '../doc';
import { plainText } from '../format';

const props = defineProps<{ node: TspNode }>();
const value = computed(() => Math.max(0, Math.min(1, Number(props.node.p.value) || 0)));
const parts = computed<any[]>(() => (Array.isArray(props.node.p.parts) ? props.node.p.parts : []));
const marks = computed<any[]>(() => (Array.isArray(props.node.p.marks) ? props.node.p.marks : []));
const level = computed(() => {
  const th = props.node.p.thresholds || {};
  if (th.bad != null && value.value >= th.bad) return 'bad';
  if (th.warn != null && value.value >= th.warn) return 'warn';
  return '';
});
</script>

<style scoped>
.k-meter {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 11px;
  color: var(--cs-fg-60);
  min-width: 0;
}
.bar {
  position: relative;
  display: inline-flex;
  width: 80px;
  height: 4px;
  border-radius: 2px;
  background: var(--cs-fg-12);
  overflow: visible;
}
.sz-lg .bar {
  width: 100%;
  min-width: 160px;
  height: 8px;
  border-radius: 4px;
}
.fill, .part {
  height: 100%;
  border-radius: inherit;
  background: var(--cs-fg-66);
}
.fill.warn { background: var(--vscode-editorWarning-foreground); }
.fill.bad { background: var(--vscode-errorForeground); }
.part { border-radius: 0; }
.part.hatch {
  background: repeating-linear-gradient(45deg, var(--cs-fg-36) 0 2px, transparent 2px 4px);
}
.tk-accent { background: var(--vscode-textLink-foreground); }
.tk-success { background: var(--vscode-testing-iconPassed, #3fb950); }
.tk-warning { background: var(--vscode-editorWarning-foreground); }
.tk-error { background: var(--vscode-errorForeground); }
.tk-muted, .tk-dim { background: var(--cs-fg-36); }
.mark {
  position: absolute;
  top: -2px;
  bottom: -2px;
  width: 1px;
  background: var(--cs-fg-52);
}
.tot {
  color: var(--cs-fg-36);
}
</style>
