<template>
  <span ref="rootEl" class="k-menu" :class="{ open: shown }">
    <button type="button" class="k-menu-trigger" :title="p.title ? plainText(p.title) : undefined" @click.stop="onTrigger">
      <Spans v-if="p.label || p.text" :value="p.label || p.text" />
      <OmpIcon :name="p.icon || 'chev'" />
    </button>
    <div v-if="shown" class="k-menu-list dropdown-popover-like" :class="{ end: p.align === 'end' }">
      <div class="menu-content">
        <template v-for="(it, i) in flat" :key="i">
          <DropdownSectionHeader v-if="it.group != null" :text="plainText(it.group)" />
          <DropdownItem
            v-else
            :item="{
              id: String(it.id),
              label: plainText(it.label),
              detail: it.detail ? plainText(it.detail) : undefined,
              checked: !!(it.checked || it.radio),
              disabled: !!it.disabled,
            }"
            :index="i"
            :is-selected="it.id === p.active"
            @click="pick(it)"
          />
        </template>
      </div>
    </div>
  </span>
</template>

<script setup lang="ts">
/**
 * menu: a dropdown; an item is action <item id> on the menu. omp keeps some open itself
 * (p.open, after the trigger's toggle); a menu that comes with its items (plan review's
 * Approve options, its model picker) is opened here: omp never sets open on those.
 * The list is the Claude UI's dropdown (its container look, DropdownItem rows with the
 * check on the chosen one, DropdownSectionHeader for groups), opening above the trigger.
 */
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { DropdownItem, DropdownSectionHeader } from '../../components/Dropdown';
import Spans from '../Spans.vue';
import OmpIcon from '../OmpIcon.vue';
import type { TspNode } from '../doc';
import { plainText } from '../format';
import { useOmp } from '../context';

const props = defineProps<{ node: TspNode }>();
const ctx = useOmp();
const p = computed(() => props.node.p);
const flat = computed(() => {
  const out: any[] = [];
  for (const it of Array.isArray(p.value.items) ? p.value.items : []) {
    if (it && Array.isArray(it.items)) { out.push({ group: it.label }); out.push(...it.items.filter(Boolean)); }
    else if (it) out.push(it);
  }
  return out;
});
const rootEl = ref<HTMLElement>();
const local = ref(false);
const shown = computed(() => !!p.value.open || local.value);
function onTrigger(): void {
  const open = shown.value;
  local.value = !open && flat.value.length > 0;
  ctx.event({ ev: 'toggle', id: props.node.id, collapsed: open });
}
function pick(it: any): void {
  if (it.disabled) return;
  local.value = false;
  ctx.event({ ev: 'action', id: props.node.id, act: it.id });
  ctx.focusKeys();
}
// a click elsewhere or Esc closes the list
const onDocDown = (e: MouseEvent) => { if (!rootEl.value?.contains(e.target as Node)) local.value = false; };
const onDocKey = (e: KeyboardEvent) => {
  if (e.key === 'Escape' && local.value) { e.preventDefault(); e.stopPropagation(); local.value = false; }
};
watch(local, (on) => {
  if (on) {
    document.addEventListener('mousedown', onDocDown, true);
    document.addEventListener('keydown', onDocKey, true);
  } else {
    document.removeEventListener('mousedown', onDocDown, true);
    document.removeEventListener('keydown', onDocKey, true);
  }
});
onBeforeUnmount(() => { document.removeEventListener('mousedown', onDocDown, true); document.removeEventListener('keydown', onDocKey, true); });
</script>

<style scoped>
.k-menu {
  position: relative;
  display: inline-flex;
}
.k-menu-trigger {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 6px;
  border: none;
  border-radius: 4px;
  background: transparent;
  color: inherit;
  font: inherit;
  font-size: 12px;
  line-height: 16px;
  cursor: pointer;
}
.k-menu-trigger:hover,
.open > .k-menu-trigger {
  background: var(--cs-fg-8);
}
/* the Claude UI's dropdown container (Dropdown.vue) */
.k-menu-list {
  position: absolute;
  bottom: calc(100% + 4px);
  left: 0;
  z-index: 30;
  min-width: 180px;
  max-width: 320px;
  max-height: 320px;
  overflow-y: auto;
  box-sizing: border-box;
  border-radius: 6px;
  background-color: var(--vscode-dropdown-background);
  border: 1px solid var(--vscode-commandCenter-inactiveBorder, var(--vscode-widget-border));
  box-shadow: 0 0 8px 2px color-mix(in srgb, var(--vscode-widget-shadow) 30%, transparent);
  font-size: 12px;
}
.k-menu-list.end {
  left: auto;
  right: 0;
}
.menu-content {
  padding: 0.125rem;
  display: flex;
  flex-direction: column;
  gap: 1px;
}
</style>
