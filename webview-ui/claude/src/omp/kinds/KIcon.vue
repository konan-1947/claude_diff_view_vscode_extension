<template>
  <OmpIcon :name="node.p.name" />
</template>

<script setup lang="ts">
import OmpIcon from '../OmpIcon.vue';
import type { TspNode } from '../doc';

defineProps<{ node: TspNode }>();
</script>
