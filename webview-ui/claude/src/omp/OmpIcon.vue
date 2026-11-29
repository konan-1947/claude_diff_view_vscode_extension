<template>
  <span v-if="codicon" class="omp-icon codicon" :class="'codicon-' + codicon" :data-name="name" />
  <span v-else class="omp-icon omp-icon-dot" :data-name="name">•</span>
</template>

<script setup lang="ts">
/** An omp icon name drawn as a codicon */
import { computed } from 'vue';
import { codiconOf } from './format';

const props = defineProps<{ name: unknown }>();
const codicon = computed(() => codiconOf(props.name));
</script>

<style scoped>
.omp-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  font-size: 14px;
  line-height: inherit;
  color: var(--cs-fg-60);
}
.omp-icon-dot {
  min-width: 1em;
}
</style>
