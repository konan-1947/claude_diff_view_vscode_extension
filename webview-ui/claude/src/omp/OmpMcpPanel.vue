<template>
  <!-- OMP2 UI `/mcp`: omp's servers (read from its `/mcp list` report, mcp.ts) in the
       Claude UI's MCP panel; R / E / A type omp's own /mcp commands (OmpPage). -->
  <CommandPanel
    ref="panelRef"
    title="MCP servers"
    :subtitle="subtitle"
    :actions="actions"
    :hint="['↑/↓ to select', 'R reconnect', 'E enable/disable', 'A add', 'Esc to close']"
    @cancel="emit('close')"
    @key="onKey"
  >
    <McpServerList :rows="rows" :index="index" :working="working" :loading="loading" :error="error" @select="index = $event">
      <template #empty>No MCP servers configured. Press A to add one.</template>
    </McpServerList>
  </CommandPanel>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import CommandPanel, { type CommandPanelAction } from '../components/CommandPanel/CommandPanel.vue';
import McpServerList, { type McpRow } from '../components/CommandPanel/McpServerList.vue';
import type { OmpMcpServer } from './mcp';

const props = defineProps<{
  servers: OmpMcpServer[];
  loading: boolean;
  working: string | null;
  error: string;
}>();
const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'run', action: 'reconnect' | 'enable' | 'disable', name: string): void;
  (e: 'add'): void;
}>();

const panelRef = ref<InstanceType<typeof CommandPanel>>();
const index = ref(0);
const selected = computed(() => props.servers[index.value]);

// the selection follows its server across a refresh
watch(() => props.servers, (list, old) => {
  const keep = old?.[index.value]?.name;
  const at = keep ? list.findIndex((s) => s.name === keep) : -1;
  index.value = at >= 0 ? at : Math.min(index.value, Math.max(0, list.length - 1));
});

const TONE: Record<OmpMcpServer['tone'], McpRow['tone']> = { success: 'ok', warning: 'warn', muted: 'off' };
const rows = computed<McpRow[]>(() => props.servers.map((s) => ({
  name: s.name,
  tone: TONE[s.tone],
  status: [s.status, s.detail].filter(Boolean).join(', '),
  scope: [s.scope, s.transport].filter(Boolean).join(' '),
})));

const subtitle = computed(() => {
  const n = props.servers.length;
  return n ? `${props.servers.filter((s) => s.status === 'connected').length}/${n} connected` : '';
});

/** omp lists a server it will not connect as inactive (config), disabled (discovered) or replaced (built-in) */
const isOff = computed(() => /^(inactive|disabled|replaced)/.test(selected.value?.status ?? ''));

function run(action: 'reconnect' | 'enable' | 'disable'): void {
  const s = selected.value;
  if (s && !props.working) emit('run', action, s.name);
}
function toggle(): void {
  run(isOff.value ? 'enable' : 'disable');
}

function onKey(event: KeyboardEvent): void {
  const n = props.servers.length;
  const key = event.key.toLowerCase();
  let handled = true;
  if (event.ctrlKey || event.altKey || event.metaKey) handled = false;
  else if (n > 0 && (key === 'arrowdown' || key === 'j')) index.value = (index.value + 1) % n;
  else if (n > 0 && (key === 'arrowup' || key === 'k')) index.value = (index.value - 1 + n) % n;
  else if (key === 'r') run('reconnect');
  else if (key === 'e' || key === ' ') toggle();
  else if (key === 'a') emit('add');
  else handled = false;
  if (handled) {
    event.preventDefault();
    event.stopPropagation();
  }
}

const actions = computed<CommandPanelAction[]>(() => [
  ...(selected.value
    ? [
        { label: 'Reconnect', key: 'R', run: () => run('reconnect') },
        { label: isOff.value ? 'Enable' : 'Disable', key: 'E', run: toggle },
      ]
    : []),
  { label: 'Add', key: 'A', run: () => emit('add') },
]);

defineExpose({ focus: () => panelRef.value?.focus() });
</script>
