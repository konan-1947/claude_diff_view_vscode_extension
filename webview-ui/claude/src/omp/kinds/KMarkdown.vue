<template>
  <div class="k-md" :class="{ streaming: !!node.p.stream, 'is-doc': node.k === 'doc' }">
    <TextBlock :block="block" />
  </div>
</template>

<script setup lang="ts">
/** md / doc: markdown through the Claude UI's TextBlock (code blocks with copy, mermaid, images) */
import { computed } from 'vue';
import TextBlock from '../../components/Messages/blocks/TextBlock.vue';
import type { TspNode } from '../doc';

const props = defineProps<{ node: TspNode }>();
const block = computed(() => ({ type: 'text' as const, text: String(props.node.p.text ?? '') }));
</script>

<style scoped>
.k-md {
  min-width: 0;
}
</style>
