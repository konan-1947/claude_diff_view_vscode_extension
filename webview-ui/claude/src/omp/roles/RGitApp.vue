<template>
  <div class="omp-git">
    <TspKids :node="node" />
  </div>
</template>

<script setup lang="ts">
/**
 * omp.app.git (/git): omp's git app fills the chat area: the diff on the left
 * (scrolls), changes + commit on the right (300px), stacked when the pane is narrow.
 * Its parts are omp's nodes, drawn in the Claude UI's look: the tool bar and the list
 * heads as command panel text actions (cp-action), file rows as ListPanel rows
 * (RGitFile: file icon, folder, git status colour), the commit form as the input's
 * frame (.full-input-box look) with its button row.
 */
import TspKids from '../TspKids.vue';
import type { TspNode } from '../doc';

defineProps<{ node: TspNode }>();
</script>

<style scoped>
.omp-git {
  display: flex;
  flex-direction: row;
  align-items: stretch;
  flex: 1 1 auto;
  min-height: 0;
  width: 100%;
  height: 100%;
  font-size: 13px;
  line-height: 20px;
  container-type: inline-size;
}
.omp-git > :deep([data-role='omp.app.git.main']) {
  flex: 1 1 auto;
  min-width: 0;
  min-height: 0;
  padding-right: 12px;
  gap: 8px;
}
.omp-git :deep([data-role='omp.app.git.main'] > .k-diff) {
  flex: 1 1 auto;
  min-height: 0;
  overflow: auto;
  border: 1px solid var(--cs-fg-12);
  border-radius: var(--cs-radius-lg);
  background: var(--vscode-editor-background);
}
.omp-git :deep([data-role='omp.app.git.main'] > .k-diff .k-diff-path) {
  padding: 4px 8px;
  border-bottom: 1px solid var(--cs-fg-12);
}
/* the side column stays put: its head and the commit form are fixed, only the file
   lists between them scroll */
.omp-git > :deep([data-role='omp.app.git.side']) {
  flex: 0 0 300px;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  padding-left: 12px;
  border-left: 1px solid var(--cs-fg-12);
  gap: 10px;
}
.omp-git :deep([data-role='omp.app.git.side'] > [data-role='omp.app.git.changes']) {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
}
.omp-git :deep([data-role='omp.app.git.changes'] > *),
.omp-git :deep([data-role='omp.app.git.side'] > :not([data-role='omp.app.git.changes'])),
.omp-git :deep([data-role='omp.app.git.main'] > [data-role='omp.app.git.bar']) {
  flex: none;
}
.omp-git :deep([data-role='omp.app.git.bar']) {
  flex-wrap: wrap !important;
  row-gap: 6px;
}
.omp-git :deep([data-role='omp.app.git.tools']),
.omp-git :deep([data-role='omp.app.git.acts']) {
  flex-wrap: wrap !important;
}
.omp-git :deep([data-role='omp.app.git.where']),
.omp-git :deep([data-role='omp.app.git.title']) {
  min-width: 0;
  white-space: nowrap;
}
.omp-git :deep([data-role='omp.app.git.where'] .k-text),
.omp-git :deep([data-role='omp.app.git.title'] .k-text) {
  white-space: nowrap;
}
.omp-git :deep(.k-button) {
  white-space: nowrap;
}
/* buttons: the command panel's text actions */
.omp-git :deep(.k-button) {
  height: auto;
  min-height: 22px;
  padding: 2px 6px;
  border: none;
  border-radius: 4px;
  background: transparent;
  color: var(--cs-fg-74);
  font-size: 12px;
  line-height: 16px;
  box-shadow: none;
}
.omp-git :deep(.k-button:hover) {
  background: var(--cs-fg-8);
  color: var(--cs-fg);
}
.omp-git :deep(.k-button .k-key) {
  border: none;
  background: none;
  padding: 0;
  color: var(--cs-fg-36);
  font-size: 11px;
  font-family: inherit;
  opacity: 1;
}
.omp-git :deep([data-role='omp.app.git.tools'] [data-role='omp.btn']),
.omp-git :deep([data-role='omp.app.git.foot'] [data-role='omp.btn']) {
  background: var(--cs-fg-14);
  color: var(--cs-fg);
}
.omp-git :deep([data-role='omp.app.ibtn']) {
  min-width: 22px;
  justify-content: center;
  padding: 3px;
}
/* view switches (File / Split / Inline / Hunks, Path / Tree): text actions, the current one marked */
.omp-git :deep(.k-tabs) {
  background: none;
  padding: 0;
  gap: 2px;
}
.omp-git :deep(.k-tab) {
  padding: 2px 6px;
  border-radius: 4px;
  color: var(--cs-fg-74);
  box-shadow: none;
}
.omp-git :deep(.k-tab:hover) {
  background: var(--cs-fg-8);
}
.omp-git :deep(.k-tab.on) {
  background: var(--cs-fg-8);
  color: var(--cs-fg);
  box-shadow: none;
}
/* list heads: the dropdown's section header (small, muted) with the count and actions */
.omp-git :deep([data-role^='omp.app.git.sechead']) {
  font-size: 11px;
  line-height: 22px;
  font-weight: 500;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--cs-fg-52);
}
.omp-git :deep([data-role^='omp.app.git.sechead'] .k-button) {
  text-transform: none;
  letter-spacing: 0;
}
.omp-git :deep([data-role='omp.app.git.files'] .k-empty) {
  padding: 2px 6px;
  font-size: 12px;
  color: var(--cs-fg-36);
}
.omp-git :deep([data-role^='omp.app.git.sechead'] > .k-box:first-child) {
  cursor: pointer;
}
/* commit form: the input's frame, the summary and description as its text lines */
.omp-git :deep([data-role='omp.app.git.commit']) {
  gap: 2px !important;
  padding: 8px 8px 4px 12px;
  border: 1px solid var(--cs-fg-12);
  border-radius: var(--cs-radius-xl, 12px);
  background: var(--vscode-input-background);
}
.omp-git :deep([data-role='omp.app.git.commit']:focus-within) {
  border-color: var(--cs-fg-20);
}
.omp-git :deep([data-role='omp.app.git.summary']),
.omp-git :deep([data-role='omp.app.git.body']) {
  display: block;
  padding: 2px 0;
  cursor: text;
}
.omp-git :deep([data-role='omp.app.git.summary']) {
  font-weight: 500;
}
.omp-git :deep([data-role='omp.app.git.body']) {
  min-height: 2.6em;
  color: var(--cs-fg-74);
}
.omp-git :deep([data-role='omp.app.git.foot']) {
  height: 28px;
  font-size: 12px;
  color: var(--cs-fg-60);
}
.omp-git :deep([data-role='omp.app.git.toggle']) {
  padding: 2px 6px;
  border-radius: 4px;
}
.omp-git :deep([data-role='omp.app.git.toggle']:hover) {
  background: var(--cs-fg-8);
}
.omp-git :deep([data-role='omp.app.git.toggle']) {
  cursor: pointer;
  white-space: nowrap;
}
.omp-git :deep([data-role='omp.app.git.foot']) {
  gap: 8px;
}
.omp-git :deep([data-role^='omp.app.git.file'] .k-item) {
  padding: 2px 6px;
}
@container (max-width: 700px) {
  .omp-git {
    flex-direction: column;
    overflow-y: auto;
  }
  .omp-git > :deep([data-role='omp.app.git.main']) {
    flex: none;
    padding-right: 0;
  }
  .omp-git :deep([data-role='omp.app.git.main'] > .k-diff) {
    flex: none;
    max-height: 60vh;
  }
  .omp-git > :deep([data-role='omp.app.git.side']) {
    flex: none;
    padding: 10px 0 0;
    border-left: 0;
    border-top: 1px solid var(--cs-fg-12);
    overflow: visible;
  }
  .omp-git :deep([data-role='omp.app.git.side'] > [data-role='omp.app.git.changes']) {
    flex: none;
    overflow: visible;
  }
}
</style>
