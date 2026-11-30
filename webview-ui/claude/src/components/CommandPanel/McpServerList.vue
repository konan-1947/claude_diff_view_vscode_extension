<template>
  <!-- The rows of an MCP panel (a status dot, the name, its status, its scope), shared by
       the Claude UI's /mcp (McpPanel) and the OMP2 UI's (OmpMcpPanel). -->
  <div v-if="loading && rows.length === 0" class="mp-empty">Loading…</div>
  <div v-else-if="rows.length === 0" class="mp-empty"><slot name="empty" /></div>
  <div v-else class="mp-list" role="listbox">
    <div
      v-for="(row, i) in rows"
      :key="row.name"
      role="option"
      :aria-selected="i === index"
      :class="['mp-row', { active: i === index }]"
      @mousedown.prevent
      @click="emit('select', i)"
    >
      <span :class="['mp-dot', row.tone]" />
      <span class="mp-name">{{ row.name }}</span>
      <span class="mp-status">{{ working === row.name ? 'working…' : row.status }}</span>
      <span v-if="row.scope" class="mp-scope">{{ row.scope }}</span>
    </div>
  </div>
  <div v-if="error" class="mp-error">{{ error }}</div>
</template>

<script setup lang="ts">
export interface McpRow {
  name: string
  /** The dot's colour: ok (connected), bad (failed), warn (needs auth, connecting, inactive), off */
  tone: 'ok' | 'bad' | 'warn' | 'off'
  status: string
  scope?: string
}

withDefaults(defineProps<{
  rows: McpRow[]
  index: number
  /** The server an action is running on: its status reads "working…" */
  working?: string | null
  loading?: boolean
  error?: string
}>(), { working: null, loading: false, error: '' })

const emit = defineEmits<{ (e: 'select', index: number): void }>()
</script>

<style scoped>
.mp-list {
  display: flex;
  flex-direction: column;
  max-height: 240px;
  overflow-y: auto;
}

.mp-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 3px 6px;
  border-radius: 4px;
  cursor: pointer;
  color: var(--cs-fg-74);
}

.mp-row.active {
  background: var(--cs-fg-8);
  color: var(--cs-fg);
}

.mp-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  flex-shrink: 0;
  background: var(--cs-fg-20);
}

.mp-dot.ok {
  background: var(--vscode-testing-iconPassed, #3fb950);
}

.mp-dot.bad {
  background: var(--vscode-errorForeground, #f14c4c);
}

.mp-dot.warn {
  background: var(--vscode-editorWarning-foreground, #cca700);
}

.mp-name {
  flex-shrink: 0;
}

.mp-status {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--cs-fg-36);
}

.mp-scope {
  font-size: 11px;
  color: var(--cs-fg-36);
}

.mp-empty {
  text-align: center;
  color: var(--cs-fg-36);
}

.mp-error {
  margin-top: 4px;
  color: var(--vscode-errorForeground);
  overflow-wrap: anywhere;
}
</style>
