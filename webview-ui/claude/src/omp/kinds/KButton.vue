<template>
  <Button
    :variant="variant"
    size="small"
    :disabled="!!p.disabled"
    class="k-button"
    :class="{ danger: p.variant === 'danger', on: !!p.on }"
    :title="p.href ? String(p.href) : undefined"
    @click="onClick"
  >
    <template v-if="p.icon || isPill" #icon>
      <OmpIcon v-if="p.icon" :name="p.icon" />
      <!-- a pill without ✓ keeps the icon's column, so all answers start at one edge -->
      <span v-else class="pill-gap" />
    </template>
    <Spans :value="text" />
    <kbd v-if="Array.isArray(p.keys) && p.keys.length" class="tsp-kbd k-key">{{ p.keys.map(keyLabel).join('+') }}</kbd>
  </Button>
</template>

<script setup lang="ts">
/** button: the Claude UI button; a click is omp's action click, or opens its href */
import { computed } from 'vue';
import Button from '../../components/Common/Button.vue';
import Spans from '../Spans.vue';
import OmpIcon from '../OmpIcon.vue';
import type { TspNode } from '../doc';
import { baseRole, keyLabel } from '../format';
import { useOmp } from '../context';

const props = defineProps<{ node: TspNode }>();
const ctx = useOmp();
const p = computed(() => props.node.p);
const variant = computed(() => (p.value.variant === 'primary' ? 'primary' : 'secondary'));
// an answered question's pill: omp sends the label cut to fit a terminal row (its full
// text in title); here it wraps instead, so it shows the whole answer
const isPill = computed(() => baseRole(p.value.role) === 'omp.ask.pill');
const text = computed(() => (isPill.value && typeof p.value.title === 'string' && p.value.title
  ? p.value.title
  : p.value.text ?? p.value.label ?? ''));

function onClick(e: MouseEvent): void {
  // a click action is run by TspNode (p.actions.click)
  if (p.value.actions?.click) return;
  e.stopPropagation();
  if (p.value.href) ctx.open(String(p.value.href));
  else ctx.event({ ev: 'action', id: props.node.id, act: 'click' });
}
</script>

<style scoped>
.k-button {
  flex: none;
  white-space: nowrap;
}
.k-button.danger {
  color: var(--vscode-errorForeground);
}
.k-key {
  margin-left: 2px;
  opacity: 0.7;
}
</style>
