<template>
  <TspNode v-for="c in ids" :id="c" :key="c" />
</template>

<script setup lang="ts">
/** The children of a node, in order (skipping one drawn elsewhere, such as a card's head) */
import { computed } from 'vue';
import TspNode from './TspNode.vue';
import type { TspNode as Node } from './doc';

const props = defineProps<{ node: Node; skip?: string | null }>();
const ids = computed(() => (props.skip ? props.node.c.filter((c) => c !== props.skip) : props.node.c));
</script>
