<template>
  <div class="omp-welcome">
    <div class="logo">
      <span class="pi">π</span>
      <div class="mark">
        <span class="name">omp</span>
        <span v-if="version" class="version">{{ version }}</span>
      </div>
    </div>
    <div v-if="tip" class="tip"><span class="codicon codicon-lightbulb" /> <span>{{ tip }}</span></div>
  </div>
</template>

<script setup lang="ts">
/** omp.welcome: the empty chat's logo (in the Claude Code logo's place) and omp's tip */
import { computed } from 'vue';
import type { TspNode } from '../doc';
import { plainText } from '../format';
import { useOmp } from '../context';

const props = defineProps<{ node: TspNode }>();
const ctx = useOmp();

function find(role: string, id = props.node.id): any {
  const n = ctx.doc.get(id);
  if (!n) return null;
  if (n.p.role === role) return n;
  for (const c of n.c) {
    const hit = find(role, c);
    if (hit) return hit;
  }
  return null;
}
const version = computed(() => {
  const n = find('omp.welcome.version');
  return n ? plainText(n.p.spans || n.p.text) : '';
});
const tip = computed(() => {
  const n = find('omp.welcome.tip-text');
  return n ? plainText(n.p.spans || n.p.text) : '';
});
</script>

<style scoped>
.omp-welcome {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 14px;
  padding: 24px 0 8px;
  user-select: none;
}
.logo {
  display: flex;
  align-items: center;
  gap: 12px;
}
.pi {
  font-size: 40px;
  line-height: 1;
  font-weight: 700;
  color: var(--app-claude-orange);
}
.mark {
  display: flex;
  flex-direction: column;
  line-height: 1.3;
}
.name {
  font-size: 18px;
  font-weight: 600;
}
.version {
  font-size: 12px;
  color: var(--cs-fg-52);
  font-family: var(--vscode-editor-font-family, monospace);
}
.tip {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  max-width: 480px;
  font-size: 12px;
  line-height: 18px;
  color: var(--cs-fg-52);
  text-align: center;
}
.tip .codicon {
  font-size: 13px;
  margin-top: 2px;
}
</style>
