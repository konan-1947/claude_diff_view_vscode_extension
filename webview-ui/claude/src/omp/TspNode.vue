<template>
  <component
    :is="comp"
    v-if="node && !node.p.hidden && !skipped"
    :node="node"
    v-bind="attrs"
  />
</template>

<script setup lang="ts">
/**
 * One TSP node: picks its component by role (roles/), else by kind (kinds/),
 * and applies the props every kind shares (role, tone, grow/shrink/min, title,
 * aria, focus, enter motion) plus p.actions (click, dblclick, right-click hold).
 */
import { computed, inject } from 'vue';
import { OmpSkipKey, useOmp } from './context';
import { componentFor } from './registry';
import { baseRole } from './format';

const props = defineProps<{ id: string; force?: boolean }>();
const ctx = useOmp();
const skip = inject(OmpSkipKey, null);
// drawn elsewhere by a container (see OmpSkipKey)
const skipped = computed(() => !props.force && !!skip?.value.has(props.id));
const node = computed(() => ctx.doc.get(props.id));
const comp = computed(() => (node.value ? componentFor(node.value) : null));

/** Kinds that read p.actions themselves (rows of their own) */
const OWN_ACTIONS = new Set(['item', 'picker', 'prefs']);

const attrs = computed(() => {
  const n = node.value;
  if (!n) return {};
  const p = n.p;
  const cls: string[] = ['tsp-n', 'k-' + n.k];
  const style: Record<string, string> = {};
  if (typeof p.tone === 'string' && p.tone) cls.push('tone-' + p.tone);
  if (p.grow) { style.flexGrow = String(Number(p.grow) || 1); style.minWidth = '0'; }
  if (p.shrink === false || p.shrink === 0) style.flexShrink = '0';
  else if (p.shrink) { style.flexShrink = String(Number(p.shrink) || 1); style.minWidth = '0'; style.overflow = 'hidden'; }
  if (p.min && typeof p.min === 'object') {
    if (p.min.w != null) style.minWidth = typeof p.min.w === 'number' ? p.min.w + 'px' : String(p.min.w);
    if (p.min.h != null) style.minHeight = typeof p.min.h === 'number' ? p.min.h + 'px' : String(p.min.h);
  }
  if (p.folded) cls.push('is-folded');
  // omp's motion only for nodes that arrive live, not for a restored document
  if (n.fresh && (p.motionKey != null || p.transition)) cls.push('tsp-enter');
  if (ctx.doc.focusId.value === n.id && n.k !== 'editor' && n.k !== 'input') cls.push('tsp-focus');
  const out: Record<string, unknown> = {
    class: cls,
    style,
    'data-tsp-id': n.id,
  };
  const role = baseRole(p.role);
  if (role) out['data-role'] = role;
  // the rewind picker marks the turn it would keep from (pick) and what it drops (drop)
  if (p.mark === 'pick' || p.mark === 'drop') out['data-mark'] = p.mark;
  if (typeof p.title === 'string' && p.title && n.k !== 'picker' && n.k !== 'prefs' && n.k !== 'overlay') out.title = p.title;
  if (p.aria) out['aria-label'] = String(p.aria);
  const actions = p.actions && typeof p.actions === 'object' ? p.actions : null;
  if (actions && !OWN_ACTIONS.has(n.k)) {
    if (typeof actions.click === 'string') {
      cls.push('tsp-act');
      out.onClick = (e: MouseEvent) => {
        e.stopPropagation();
        ctx.runAction(n, actions.click, e, e.currentTarget as HTMLElement);
      };
    }
    if (typeof actions.dblclick === 'string') {
      out.onDblclick = (e: MouseEvent) => {
        e.stopPropagation();
        ctx.runAction(n, actions.dblclick, e, e.currentTarget as HTMLElement);
      };
    }
    if (Array.isArray(actions.hold) && actions.hold.length) {
      out.onContextmenu = (e: MouseEvent) => {
        e.preventDefault();
        e.stopPropagation();
        ctx.showHold(n, actions.hold, e.clientX, e.clientY);
      };
    }
  }
  return out;
});
</script>
