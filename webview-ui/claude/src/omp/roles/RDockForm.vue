<template>
  <div class="full-input-box omp-dock-form">
    <div v-if="head" class="cp-header">
      <span class="cp-title"><TspNode :id="head" force /></span>
    </div>
    <TspNode v-for="id in bodyIds" :id="id" :key="id" />
    <div v-if="actions" class="df-actions">
      <TspNode :id="actions" force />
    </div>
  </div>
</template>

<script setup lang="ts">
/**
 * omp's forms in the dock (hook editor: a title, an input, Cancel / Submit) in the
 * input's frame: the title as a command panel's muted title, the input as the
 * composer's text line, the actions as the button row (text actions, primary last).
 */
import { computed, provide } from 'vue';
import '../../components/CommandPanel/panel.css';
import TspNode from '../TspNode.vue';
import type { TspNode as Node } from '../doc';
import { baseRole } from '../format';
import { OmpSkipKey, useOmp } from '../context';

const props = defineProps<{ node: Node }>();
const ctx = useOmp();
const roleOf = (id: string) => baseRole(ctx.doc.get(id)?.p.role);
const head = computed(() => props.node.c.find((id) => /\.head$/.test(roleOf(id))) ?? null);
const actions = computed(() => props.node.c.find((id) => roleOf(id) === 'omp.actions') ?? null);
const bodyIds = computed(() => props.node.c.filter((id) => id !== head.value && id !== actions.value));
provide(OmpSkipKey, computed<ReadonlySet<string>>(() => new Set()));
</script>

<style scoped>
.omp-dock-form {
  gap: 4px;
  font-size: 12px;
  line-height: 16px;
}
.cp-title :deep(.k-box),
.cp-title :deep(.k-text) {
  color: var(--cs-fg-66);
}
.omp-dock-form :deep(.k-editor) {
  min-height: 44px;
  font-size: 13px;
  line-height: 20px;
}
.df-actions {
  height: 28px;
  display: flex;
  align-items: center;
}
.df-actions > :deep(*) {
  flex: 1;
  display: flex;
  align-items: center;
  gap: 2px;
}
.df-actions :deep(.k-button) {
  height: auto;
  padding: 2px 6px;
  border: none;
  border-radius: 4px;
  background: transparent;
  color: var(--cs-fg-74);
  font-size: 12px;
  line-height: 16px;
  box-shadow: none;
}
.df-actions :deep(.k-button:hover) {
  background: var(--cs-fg-8);
}
.df-actions :deep(.k-button.cursor-button-primary) {
  background: var(--cs-fg-14);
  color: var(--cs-fg);
}
.df-actions :deep(.k-button .k-key) {
  border: none;
  background: none;
  padding: 0;
  color: var(--cs-fg-36);
  font-size: 11px;
  font-family: inherit;
  opacity: 1;
}
</style>
