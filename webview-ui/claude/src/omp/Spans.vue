<template>
  <span class="tsp-spans">
    <template v-if="typeof value === 'string' || typeof value === 'number'">{{ value }}</template>
    <template v-else-if="Array.isArray(value)">
      <template v-for="(sp, i) in parts" :key="i">
        <template v-if="typeof sp === 'string'">{{ sp }}</template>
        <a v-else-if="sp.href" :class="sp.cls" class="tsp-link" :data-href="sp.href" :title="sp.href">{{ sp.text }}</a>
        <kbd v-else-if="sp.key" :class="sp.cls" class="tsp-kbd">{{ sp.text }}</kbd>
        <span v-else :class="sp.cls">{{ sp.text }}</span>
      </template>
    </template>
  </span>
</template>

<script setup lang="ts">
/**
 * omp spans: a string, or [{ t, s, href }] where s holds style tokens (dim, strong,
 * accent, mono, key, statusLine…), drawn as ts-<token> classes (omp.css). Nerd-font
 * glyphs (token icon) are dropped: no such font here.
 */
import { computed } from 'vue';

const props = defineProps<{ value: unknown }>();

type Part = string | { text: string; cls: string; href?: string; key: boolean };

const parts = computed<Part[]>(() => {
  if (!Array.isArray(props.value)) return [];
  const out: Part[] = [];
  for (const sp of props.value) {
    if (sp == null) continue;
    if (typeof sp === 'string') { out.push(sp); continue; }
    const tokens = String((sp as any).s || '').split(/\s+/).filter(Boolean);
    if (tokens.includes('icon')) continue;
    out.push({
      text: String((sp as any).t ?? ''),
      cls: tokens.map((t) => 'ts-' + t).join(' '),
      href: typeof (sp as any).href === 'string' ? (sp as any).href : undefined,
      key: tokens.includes('key'),
    });
  }
  return out;
});
</script>
