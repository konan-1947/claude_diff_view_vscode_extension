#!/usr/bin/env node
/*
 * Dev tool (not shipped): draws a TSP snapshot written by omp-tsp-probe.py ({"snap": "name"})
 * with res/webview/omp2/tspView.js into a standalone HTML page, then screenshots it with
 * headless Chrome, so the OMP tab's look can be checked without VS Code.
 *
 *   node scripts/omp-tsp-preview.js <snap.json> <out.png> [width] [height] [light]
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const [snapPath, outPng, width = '900', height = '900', light] = process.argv.slice(2);
if (!snapPath || !outPng) { console.error('usage: omp-tsp-preview.js <snap.json> <out.png> [width] [height] [light]'); process.exit(2); }
const root = path.resolve(__dirname, '..');
const url = (p) => 'file://' + path.join(root, p);
const dark = light !== 'light';
// A few VS Code theme variables (Dark Modern / Light Modern) so the page looks like the webview.
const theme = dark ? {
  '--vscode-font-family': 'system-ui, sans-serif', '--vscode-editor-font-family': 'monospace', '--vscode-editor-font-size': '13px',
  '--vscode-foreground': '#cccccc', '--vscode-editor-foreground': '#cccccc', '--vscode-editor-background': '#1f1f1f',
  '--vscode-sideBar-background': '#181818', '--vscode-input-background': '#313131', '--vscode-input-foreground': '#cccccc',
  '--vscode-input-placeholderForeground': '#989898', '--vscode-descriptionForeground': '#9d9d9d', '--vscode-textLink-foreground': '#4daafc',
  '--vscode-button-background': '#0078d4', '--vscode-button-foreground': '#ffffff', '--vscode-badge-background': '#616161', '--vscode-badge-foreground': '#f8f8f8',
  '--vscode-list-hoverBackground': '#2a2d2e', '--vscode-list-activeSelectionBackground': '#04395e', '--vscode-list-activeSelectionForeground': '#ffffff',
  '--vscode-editorWidget-background': '#202020', '--vscode-editorWidget-border': '#313131', '--vscode-textCodeBlock-background': '#2b2b2b',
  '--vscode-errorForeground': '#f85149', '--vscode-progressBar-background': '#0078d4', '--vscode-focusBorder': '#0078d4',
} : {
  '--vscode-font-family': 'system-ui, sans-serif', '--vscode-editor-font-family': 'monospace', '--vscode-editor-font-size': '13px',
  '--vscode-foreground': '#3b3b3b', '--vscode-editor-foreground': '#3b3b3b', '--vscode-editor-background': '#ffffff',
  '--vscode-sideBar-background': '#f8f8f8', '--vscode-input-background': '#ffffff', '--vscode-input-foreground': '#3b3b3b',
  '--vscode-input-placeholderForeground': '#767676', '--vscode-descriptionForeground': '#3b3b3b', '--vscode-textLink-foreground': '#005fb8',
  '--vscode-button-background': '#005fb8', '--vscode-button-foreground': '#ffffff', '--vscode-badge-background': '#cccccc', '--vscode-badge-foreground': '#3b3b3b',
  '--vscode-list-hoverBackground': '#f2f2f2', '--vscode-list-activeSelectionBackground': '#e8e8e8', '--vscode-list-activeSelectionForeground': '#000000',
  '--vscode-editorWidget-background': '#f8f8f8', '--vscode-editorWidget-border': '#e5e5e5', '--vscode-textCodeBlock-background': '#f2f2f2',
  '--vscode-errorForeground': '#f85149', '--vscode-progressBar-background': '#005fb8', '--vscode-focusBorder': '#005fb8',
};
const snap = fs.readFileSync(path.resolve(snapPath), 'utf8');
const html = `<!doctype html><html><head><meta charset="utf-8">
<style>:root{${Object.entries(theme).map(([k, v]) => k + ':' + v).join(';')}} html,body{margin:0;height:100%;background:var(--vscode-sideBar-background);color:var(--vscode-foreground);font-family:var(--vscode-font-family);font-size:13px}
.term-pane{position:absolute;inset:0}</style>
<link rel="stylesheet" href="${url('res/webview/omp2/tspView.css')}">
<link rel="stylesheet" href="${url('node_modules/@vscode/codicons/dist/codicon.css')}" data-codicons>
<script>window.__AI_CLI_MONACO_BASE__ = ${JSON.stringify(url('node_modules/monaco-editor/min/vs'))};
window.__AI_CLI_PREVIEW_LIBS__ = { marked: ${JSON.stringify(url('node_modules/marked/lib/marked.umd.js'))}, dompurify: ${JSON.stringify(url('node_modules/dompurify/dist/purify.min.js'))} };</script>
<script src="${url('res/webview/preview/libs.js')}"></script>
<script src="${url('res/webview/omp2/tspView.js')}"></script>
</head><body class="${dark ? 'vscode-dark' : 'vscode-light'}"><div class="term-pane omp2" id="pane"></div>
<script>
  const view = window.TspView.create({ id: 'preview', onInput() {}, onEvent() {}, onImage() {} });
  document.getElementById('pane').appendChild(view.el);
  view.apply({ t: 'reset', snap: ${snap} });
  if (${JSON.stringify(process.env.ZOOM || '')}) window.TspView.setAppearance({ zoom: Number(${JSON.stringify(process.env.ZOOM || '1')}) }, '');
</script></body></html>`;
const htmlPath = outPng.replace(/\.png$/, '') + '.html';
fs.writeFileSync(htmlPath, html);
execFileSync('google-chrome', ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--allow-file-access-from-files',
  '--virtual-time-budget=6000', '--window-size=' + width + ',' + height, '--screenshot=' + path.resolve(outPng), 'file://' + path.resolve(htmlPath)], { stdio: 'ignore' });
console.log(path.resolve(outPng));
