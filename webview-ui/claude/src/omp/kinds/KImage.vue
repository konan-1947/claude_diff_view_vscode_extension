<template>
  <span class="k-image">
    <img v-if="src" class="k-img" :src="src" :alt="alt" :style="style" @click.stop="zoom = src" />
    <span v-else class="k-logo" :class="{ big: (node.p.w || 0) > 40, builtin: !!node.p.builtin }">{{ node.p.builtin === 'omp' ? 'π' : alt || 'image' }}</span>
    <ImageLightbox v-if="src" :src="zoom" @close="zoom = null" />
  </span>
</template>

<script setup lang="ts">
/** image: a blob sent by omp (data URL), or omp's own logo (builtin) */
import { computed, ref } from 'vue';
import ImageLightbox from '../../components/Common/ImageLightbox.vue';
import type { TspNode } from '../doc';
import { plainText } from '../format';
import { useOmp } from '../context';

const props = defineProps<{ node: TspNode }>();
const ctx = useOmp();
const zoom = ref<string | null>(null);
const p = computed(() => props.node.p);
const src = computed(() => {
  const b = p.value.blob ? ctx.doc.blobs.get(p.value.blob) : undefined;
  return b ? 'data:' + (b.mime || 'image/png') + ';base64,' + b.data : '';
});
const alt = computed(() => plainText(p.value.alt));
// max: {w, h} in px, "12ch" or "4lines"
const unit = (v: unknown) => (typeof v === 'number' ? v + 'px' : /^\d+(\.\d+)?lines$/.test(String(v)) ? 'calc(' + parseFloat(String(v)) + ' * var(--cs-line-height))' : String(v));
const style = computed(() => {
  const s: Record<string, string> = {};
  if (p.value.w) s.maxWidth = p.value.w + 'px';
  if (p.value.h) s.maxHeight = p.value.h + 'px';
  if (p.value.max?.w) s.maxWidth = unit(p.value.max.w);
  if (p.value.max?.h) s.maxHeight = unit(p.value.max.h);
  return s;
});
</script>

<style scoped>
.k-image {
  display: inline-flex;
  min-width: 0;
}
.k-img {
  max-width: 100%;
  border-radius: 6px;
  cursor: zoom-in;
}
.k-logo.builtin {
  font-weight: 700;
  color: var(--app-claude-orange);
}
.k-logo.big {
  font-size: 28px;
  line-height: 1;
}
</style>
