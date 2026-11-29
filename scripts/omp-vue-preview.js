#!/usr/bin/env node
/*
 * Dev tool (not shipped): draws a TSP snapshot written by omp-tsp-probe.py with the
 * OMP2 UI page (dist/claude-ui, page 'omp', source webview-ui/claude/src/omp/) inside an
 * iframe, as the terminal webview does, then screenshots it with headless Chrome.
 * Run `npm run compile` first.
 *
 *   node scripts/omp-vue-preview.js <snap.json> <out.png> [width] [height] [light]
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const [snapPath, outPng, width = '900', height = '900', light] = process.argv.slice(2);
if (!snapPath || !outPng) { console.error('usage: omp-vue-preview.js <snap.json> <out.png> [width] [height] [light]'); process.exit(2); }
const root = path.resolve(__dirname, '..');
const url = (p) => 'file://' + path.join(root, p);
const dark = light !== 'light';
const theme = dark ? {
  '--vscode-font-family': 'system-ui, sans-serif', '--vscode-font-size': '13px', '--vscode-editor-font-family': 'monospace', '--vscode-editor-font-size': '13px',
  '--vscode-foreground': '#cccccc', '--vscode-editor-foreground': '#cccccc', '--vscode-editor-background': '#1f1f1f',
  '--vscode-sideBar-background': '#181818', '--vscode-input-background': '#313131', '--vscode-input-foreground': '#cccccc',
  '--vscode-input-placeholderForeground': '#989898', '--vscode-descriptionForeground': '#9d9d9d', '--vscode-textLink-foreground': '#4daafc',
  '--vscode-button-background': '#0078d4', '--vscode-button-foreground': '#ffffff', '--vscode-button-secondaryBackground': '#313131', '--vscode-button-secondaryForeground': '#cccccc',
  '--vscode-badge-background': '#616161', '--vscode-badge-foreground': '#f8f8f8',
  '--vscode-list-hoverBackground': '#2a2d2e', '--vscode-list-activeSelectionBackground': '#04395e', '--vscode-list-activeSelectionForeground': '#ffffff',
  '--vscode-editorWidget-background': '#202020', '--vscode-editorWidget-border': '#313131', '--vscode-textCodeBlock-background': '#2b2b2b',
  '--vscode-errorForeground': '#f85149', '--vscode-progressBar-background': '#0078d4', '--vscode-focusBorder': '#0078d4',
  '--vscode-menu-background': '#1f1f1f', '--vscode-menu-foreground': '#cccccc', '--vscode-menu-selectionBackground': '#0078d4', '--vscode-menu-selectionForeground': '#ffffff',
  '--vscode-inputOption-hoverBackground': '#5a5d5e80', '--vscode-editorWarning-foreground': '#cca700',
  '--vscode-dropdown-background': '#313131', '--vscode-widget-border': '#454545', '--vscode-widget-shadow': '#0000005c', '--vscode-commandCenter-inactiveBorder': '#ffffff26',
} : {
  '--vscode-font-family': 'system-ui, sans-serif', '--vscode-font-size': '13px', '--vscode-editor-font-family': 'monospace', '--vscode-editor-font-size': '13px',
  '--vscode-foreground': '#3b3b3b', '--vscode-editor-foreground': '#3b3b3b', '--vscode-editor-background': '#ffffff',
  '--vscode-sideBar-background': '#f8f8f8', '--vscode-input-background': '#ffffff', '--vscode-input-foreground': '#3b3b3b',
  '--vscode-input-placeholderForeground': '#767676', '--vscode-descriptionForeground': '#3b3b3b', '--vscode-textLink-foreground': '#005fb8',
  '--vscode-button-background': '#005fb8', '--vscode-button-foreground': '#ffffff', '--vscode-button-secondaryBackground': '#e5e5e5', '--vscode-button-secondaryForeground': '#3b3b3b',
  '--vscode-badge-background': '#cccccc', '--vscode-badge-foreground': '#3b3b3b',
  '--vscode-list-hoverBackground': '#f2f2f2', '--vscode-list-activeSelectionBackground': '#e8e8e8', '--vscode-list-activeSelectionForeground': '#000000',
  '--vscode-editorWidget-background': '#f8f8f8', '--vscode-editorWidget-border': '#e5e5e5', '--vscode-textCodeBlock-background': '#f2f2f2',
  '--vscode-errorForeground': '#f85149', '--vscode-progressBar-background': '#005fb8', '--vscode-focusBorder': '#005fb8',
  '--vscode-dropdown-background': '#ffffff', '--vscode-widget-border': '#e5e5e5', '--vscode-widget-shadow': '#00000029', '--vscode-commandCenter-inactiveBorder': '#00000026',
  '--vscode-menu-background': '#ffffff', '--vscode-menu-foreground': '#3b3b3b', '--vscode-menu-selectionBackground': '#005fb8', '--vscode-menu-selectionForeground': '#ffffff',
  '--vscode-inputOption-hoverBackground': '#b8b8b850', '--vscode-editorWarning-foreground': '#bf8803',
};
const vars = Object.entries(theme).map(([k, v]) => k + ':' + v).join(';');
const js = fs.readFileSync(path.join(root, 'dist/claude-ui/main.js'), 'utf8');
const css = fs.readFileSync(path.join(root, 'dist/claude-ui/style.css'), 'utf8');
const snap = fs.readFileSync(path.resolve(snapPath), 'utf8');
const esc = (t, tag) => t.replace(new RegExp('</' + tag, 'gi'), '<\\/' + tag);
const inner = '<!DOCTYPE html><html lang="en" style="' + vars + '"><head><meta charset="UTF-8">' +
  '<style>' + esc(css, 'style') + '</style>' +
  '<script>window.UIC_BOOTSTRAP={"host":"panel","page":"omp","id":"preview"};</' + 'script>' +
  '</head><body class="' + (dark ? 'vscode-dark' : 'vscode-light') + '" style="margin:0;background:var(--vscode-sideBar-background);color:var(--vscode-foreground);font-family:var(--vscode-font-family);font-size:13px">' +
  '<div id="app"></div><script type="module">' + esc(js, 'script') + '</' + 'script></body></html>';
const html = `<!doctype html><html style="${vars}"><head><meta charset="utf-8">
<style>html,body{margin:0;height:100%;background:var(--vscode-sideBar-background)} iframe{border:0;width:100%;height:100%;display:block}</style>
<script>window.__AI_CLI_MONACO_BASE__ = ${JSON.stringify(url('node_modules/monaco-editor/min/vs'))};
window.__AI_CLI_PREVIEW_LIBS__ = { marked: ${JSON.stringify(url('node_modules/marked/lib/marked.umd.js'))}, dompurify: ${JSON.stringify(url('node_modules/dompurify/dist/purify.min.js'))} };</script>
<script src="${url('res/webview/preview/libs.js')}"></script>
<script src="${url('res/webview/monacoColorize.js')}"></script>
</head><body class="${dark ? 'vscode-dark' : 'vscode-light'}"><iframe id="f"></iframe>
<script>
  const f = document.getElementById('f');
  window.addEventListener('message', (e) => {
    if (e.data && e.data.__claudeUi && e.data.message && e.data.message.type === 'hello') {
      f.contentWindow.postMessage({ type: 'omp', msg: { t: 'reset', snap: ${snap} } }, '*');
    }
  });
  f.srcdoc = ${JSON.stringify(inner).replace(/<\//g, '<\\/')};
</script></body></html>`;
const htmlPath = outPng.replace(/\.png$/, '') + '.html';
fs.writeFileSync(htmlPath, html);
execFileSync('google-chrome', ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--allow-file-access-from-files',
  '--virtual-time-budget=8000', '--window-size=' + width + ',' + height, '--screenshot=' + path.resolve(outPng), 'file://' + path.resolve(htmlPath)], { stdio: 'ignore' });
console.log(path.resolve(outPng));
