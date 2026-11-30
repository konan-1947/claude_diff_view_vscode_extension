# OMP UI vẽ lại bằng Vue của Claude UI — design

Ngày: 2026-11-29. Trạng thái: đã chốt hướng, chưa làm.

## Mục đích

Tab OMP (`kind: 'omp2'`) hiện vẽ cây TSP của omp bằng `res/webview/omp2/tspView.js` (~1.865 dòng DOM thuần) +
`tspView.css` (~550 dòng) và chỉ *bắt chước* Claude UI bằng CSS. Hai kiểu chat vì thế lệch nhau: biến `--cs-*` được
chép chứ không dùng chung, cấu trúc card/picker là của omp phủ CSS lên.

Mục tiêu: OMP **trông y hệt Claude UI** — dùng đúng component Vue và style của uic (`webview-ui/claude/`). Code uic
sạch và hợp người dùng hơn; bundle Vue nặng hơn là đánh đổi chấp nhận được.

## Mục tiêu / không phải mục tiêu

- **Có**: mọi tính năng của omp giữ nguyên (slash command, picker, settings sheet, câu hỏi, steering queue, status
  line…) — hành vi vẫn là của omp. Một vị trí/nút có thể có nhiều tính năng hơn Claude UI, nhưng **UI của nút và
  style phải là của Claude UI**.
- **Có**: thiết kế lại *tất cả* màn của omp cho ra dáng Claude UI, kể cả những màn Claude UI không có (`/git`,
  `/usage`, `/stats`, settings của omp, plan review, `/jobs`, `/hotkeys`…). Không chấp nhận kiểu "chỉ không lệch
  tông".
- **Không**: đổi engine/giao thức. `src/omp2/tspEngine.ts`, cách tìm session (`ompSessionFile.ts`), snapshot cho
  DiffManager (`ompBeforeWrite`) giữ nguyên.
- **Không**: để uic tự giữ chữ trong ô nhập (xem "Ô nhập").
- **Thất bại dù chạy được**: một màn nào đó vẫn mang dáng TUI/tspView cũ; mất tính năng omp so với tspView hiện tại;
  role mới của omp làm vỡ giao diện.

## Hiện trạng (đã đọc)

- Host: `TspEngine` spawn omp với `TERM_PROGRAM=tern`, parse APC TSP, giữ document, gửi webview
  `TspMessage` = `reset{snap}` | `ops{ops}` | `blob`. `KINDS` trong `tspEngine.ts` là danh sách loại node báo cho
  omp (omp fallback sang `rows` với loại không có).
- Webview: `terminalHtml.ts` → `onSessionCreated(kind === 'omp2')` tạo `window.TspView.create({onInput, onEvent,
  onImage, onFocus, onOpen, onDropFiles})`; message lên host: `input`, `tspEvent`, `omp2Image`, `ompFocus`,
  `ompOpen`, `ompDropFiles` (`terminalTypes.ts`, `terminalPanel.ts`). Restore: `s.omp2.reset(snap.tsp)`,
  `setExited`.
- uic: chạy trong `<iframe srcdoc>` do `res/webview/claudeFrame.js` tạo, bootstrap qua `window.UIC_BOOTSTRAP`
  (`host/page/id/resume…`), transport `VSCodeTransport` (lên: `parent.postMessage({__claudeUi: id, message})`,
  xuống: `{type: 'from-extension'}`). `App.vue` chọn trang theo `bootstrap.page`.
- Dữ liệu omp đủ ngữ nghĩa: tool node có `role: omp.tool.bash|edit|write|read|eval|task|todo|ask|wait|context|file`,
  `name`, `title`, `status`, `command`, `target`, `targetKind`, `href`, `took`, `meta`, `intent`, `collapsed`,
  con là `code` / `diff` / `col omp.run` (output `ansi`/`shell`).
- 117 snapshot probe (`/tmp/omp*/snap*.json`, omp 19.2.1): 42 kind, ~230 role. Danh sách role đầy đủ: xem phụ lục.

## Cách làm

### Đã cân nhắc

1. **Đổi TSP → `Message[]` của uic rồi dùng thẳng ChatPage/TurnView** — loại: ChatPage gắn với `Session` (Agent SDK),
   picker/overlay/settings của omp không có chỗ trong mô hình message. Chỉ dùng ý này ở cấp tool card (adapter props).
2. **Giữ tspView, viết lại CSS cho giống hơn** — loại: chính là hiện trạng, vẫn lệch, không dùng được component uic.
3. **(Chọn) Trang `omp` trong bundle uic, vẽ cây TSP bằng component Vue theo role** — giống tab Claude UI về iframe,
   theme, appearance; mỗi role có component dựng từ component uic; role chưa có component → bộ vẽ chung theo kind,
   cũng style uic. Không vỡ khi omp thêm role.

### Kiến trúc

```
host: TspEngine (giữ nguyên) ──TspMessage──▶ terminalHtml.ts ──postMessage──▶ iframe (uic, page=omp)
                                                                            OmpTransport
                                                                            useTspDocument (store reactive)
                                                                            OmpChatPage
                                                                              ├─ transcript: TspNode → registry[role] ?? registry[kind]
                                                                              ├─ dock: OmpInput (khung ChatInputBox) + queue + working + HUD
                                                                              └─ layer: overlay / picker / prefs / menu / toast
iframe ──{input | tspEvent | omp2Image | ompFocus | ompOpen | ompDropFiles}──▶ terminalHtml.ts ──▶ host
```

- **Registry**: `role` (bỏ hậu tố `-dN`) → component; không có thì `kind` → component chung. Component nhận
  `node` + `doc` (để đọc con theo id) và phát `event` (TSP event đúng ngữ nghĩa omp, vd. settings đổi trang bằng
  `action page`, không phải `select`) hoặc `keys`.
- **Store**: `shallowReactive` theo node (map id → node, mỗi node `shallowRef` props) để một op chỉ render lại node
  đó; burst ops gom theo frame (`requestAnimationFrame`).
- **Ô nhập (quyết định)**: chữ, con trỏ, ghost, lịch sử, gợi ý `/` `@` vẫn do omp giữ; phím đi xuống PTY như
  hiện nay. Phần nhìn là khung ChatInputBox + ButtonArea, được tách ra thành component trình bày (không phụ thuộc
  runtime Claude). Lý do: uic tự giữ chữ sẽ làm hỏng autocomplete/history/ghost của omp. Rủi ro cần thử: IME
  (composition) khi phím đi qua PTY.
- **Adapter tool card**: dựng `toolUse` / `toolResult` / `toolUseResult` giả từ node omp để Bash.vue, Edit.vue
  (`structuredPatch` từ node `diff`), Write.vue, Read.vue… dùng được nguyên; component nào phụ thuộc `Session`
  /`activity` thì tách phần trình bày hoặc cấp `ToolContext` rút gọn.

## Danh sách việc

Làm theo đợt; tspView cũ giữ song song (cờ chọn renderer) tới khi đợt cuối xong, để không mất tính năng giữa chừng.

### Đợt 1 — Hạ tầng + chat cơ bản

- [x] **Trang `omp`**: `App.vue` nhận `bootstrap.page === 'omp'`, không khởi `useRuntime()` Claude; `OmpChatPage.vue`.
- [x] **`OmpTransport`**: nhận `reset`/`ops`/`blob` từ parent; gửi `input`, `tspEvent`, `omp2Image`, `ompFocus`,
      `ompOpen`, `ompDropFiles`.
- [x] **`claudeFrame.js`**: tạo frame với `page: 'omp'`; appearance (font, theme, zoom) áp như tab Claude UI.
- [x] **`terminalHtml.ts`**: nhánh `omp2` dùng ClaudeFrame thay `TspView`; chuyển tiếp `TspMessage`, restore snapshot
      (`reset(snap.tsp)`), `setExited` + nút restart, focus, dispose.
- [x] **Store `useTspDocument`**: port `applyOp` (add/set/del/text/splice/move/focus/reveal), blob, regions
      main/dock/layer (theo `place()` trong tspView).
- [x] **Phím và nhập**: port `encodeKey`/`modParam` (modifyOtherKeys cho Ctrl/Shift+Enter), bracketed paste, dán ảnh
      (`sendImage`, `pasteFromClipboard`), kéo thả file explorer → `ompDropFiles`, context key `ompFocused`
      (Alt+H/L nhường omp), forward phím workbench (đã có trong claudeFrame).
- [x] **Khung trang**: layout ChatPage (messagesContainer, inputContainer), tự cuộn theo tin mới, nút "New messages",
      empty state.
- [x] **Transcript cơ bản**: `omp.user` → kiểu UserMessage (bubble + copy/rewind `omp.user.tool`, `omp.user.time`);
      `omp.assistant` md → TextBlock (markdown, mermaid, code highlight); `omp.thinking*` → ThinkingBlock/ThoughtRow;
      `omp.turn.usage`/`omp.usage.turn`/`omp.turn.copy`; `omp.welcome*` → empty state kiểu ClaudeCodeLogo với logo omp.
- [x] **Input dock**: `OmpInput` = khung ChatInputBox: chữ + caret + ghost (`editor.ghost`), placeholder, chips
      (`omp.composer.chip`, ảnh), `omp.composer.model` (dáng ModelSelect, bấm mở picker model của omp),
      `omp.composer.effort` (dáng EffortSelect), `omp.composer.context` → TokenIndicator, `omp.composer.usage`/`fact`/
      `extras`, send/stop (`editor.sendable`); `omp.working*` → WaitingIndicator; `omp.queue*` → MessageQueueList.
- [ ] **Kiểm**: `npm run typecheck` + `compile`, chạy chat thật với omp: gửi tin, steering, Esc, ảnh, `@file`,
      restore sau reload, Agent mode toggle.

### Đợt 2 — Tool card

- [~] Adapter `omp.tool.*` → props uic: `bash` → Bash.vue (command, output ansi/shell, exit code `p.exit`, đang chạy
      hiện output trực tiếp, `shell.preview`); `edit` → Edit.vue (diff → structuredPatch); `write` → Write.vue;
      `read`/`file` → Read.vue; `eval` → REPL.vue; `wait` → Poll.vue; `todo` + kind `checklist` → TodoWrite/TodoList;
      `task` + kind `agent` → Task.vue/SubagentCalls/SubagentStatusLine (badge, model, thinking, stats, retry,
      hovercard, tool đang chạy); `ask`/`answer` → AskUserQuestion.vue; `context` và tool lạ → Default.vue.
      ([~] = làm một phần. Đã xong: bash (cả output khi đang chạy), edit, write, read một file, todo, eval → REPL.vue
      (code từ các cell, output nối lại), task một subagent → thẻ Agent của Task.vue + SubagentStatusLine. Còn: xem
      "Còn lại" ở cuối danh sách.)
- [x] Trạng thái/thời gian (`status`, `took`, `elapsed.stopped`) → ToolStatusIndicator; gập/mở → `toggle` TSP event.
- [x] Link: `href` / `target:N` → `ompOpen` (file vào editor tại dòng, URL ra ngoài) qua linkHandler.
- [x] `actions.hold` (menu chuột phải) → Dropdown.

### Đợt 3 — Câu hỏi, xin quyền, thông báo

- [x] `omp.ask.*`, `omp.editor.ask` → PromptFrame + PromptOptions / AskUserQuestionPrompt (thay chỗ ô nhập như
      Claude UI); `col.folded`.
- [x] `omp.editor.ask.approval`, `omp.approval.*` → ToolPermissionPrompt.
- [x] `omp.notice.*` → NoticeBlock; `toast` → Toast.vue (ẩn sau `ttl`); `omp.error.*` → LLMErrorBlock;
      `omp.btw.note*` → kiểu BtwPanel; `omp.statsNotice`.
- [x] `omp.autocomplete` (gợi ý `/` `@`) → Dropdown của uic (DropdownItem), neo ở mép ô nhập.
- [~] HUD/tray/status: `omp.hud*` (pill, todo, activity, compaction, downloads, judge), `omp.tray`, `omp.status.*`
      (`fitStatus` theo `seg.priority`) — hàng nhỏ trên/dưới ô nhập theo kiểu ButtonArea.
      (Đã xong: pill/seg dáng nút hàng ButtonArea, fitStatus, todo → dòng "To-dos n/m" kiểu TodoList. Còn:
      compaction/downloads/judge vẫn là pill chung — chưa snapshot nào có dữ liệu của chúng.)

### Đợt 4 — Thiết kế lại các màn của omp

Mỗi màn: chụp màn hình bản hiện tại + phác thảo kiểu Claude UI, duyệt rồi mới làm.

- [x] **Picker** (kind `picker`) → kiểu ListPanel / CommandPanel: tìm kiếm, `columns` (ẩn theo `priority`, `format`),
      scopes, preview bên phải, `layout` rows/cards/tree, `chips`/`badges`/`tone`, `hits` tô đoạn khớp, `total`,
      `subtitle`; hẹp thì gập preview rồi scopes.
- [x] **Settings của omp** (kind `prefs`, `omp.prefs.*`) → component SettingsPage: SettingsSidebar (trang =
      `action page`), SettingsSection/Item, Switch, Select, NumberInput, TextInput; `defaultLabel`, `control.mono`,
      tìm kiếm.
- [x] **Menu** (kind `menu`, `buttons`, `omp.select`) → Dropdown.
- [x] **Plan review** (`omp.overlay.planReview`, `omp.plan.*`, kind `doc`) → PlanApprovalPrompt + tài liệu + mục lục
      (`omp.plan.toc`), dock Approve/Save/Cancel.
- [x] **`/usage`, `/stats`** (`omp.overlay.usage`, `omp.usage.*`, `omp.stats`, kind `chart` spark/heatmap, `meter`,
      `stats`) → theo UsageReportBlock.
- [x] **`/context`** (`omp.context.*`, `meter.parts/marks/total`).
- [x] **`/session`** (`omp.overlay.sessionInfo`, `omp.info.*`), **`/hotkeys`** (`omp.overlay.hotkeys`,
      `omp.hotkeys.*`), **`/jobs`** (`omp.overlay.jobs`, `omp.job*`, `omp.jobs.empty*`) → kiểu BackgroundTasksList,
      **hook editor** (`omp.overlay.hook-editor`), **report** (`omp.overlay.report`), `omp.agents.prompt`,
      `omp.task.assignment`.
- [x] **`/git`** (`omp.app.git.*`, `omp.app.ibtn/qbtn/seg`) — thiết kế mới: diff kiểu Edit.vue (split/unified, wrap),
      cây file + staging, ô commit (summary/body), thanh công cụ; hẹp thì xếp dọc.
- [x] Overlay chung (`overlay`, `omp.overlay`, `omp.overlay.hints`, `omp.picker.title`) → khung modal của uic.

### Đợt 5 — Bộ vẽ chung, dọn dẹp

- [x] Component chung cho cả 42 kind (col/row/card/section/rule/spacer/text/md/code/diff/ansi/shell/image/kv/stats/
      table/badge/kbd/icon/spinner/shimmer/elapsed/progress/rate/list/item/tabs/editor/input/button/status/seg/overlay/
      toast/picker/prefs/tool/checklist/agent/chart/meter/effort/doc/buttons/menu) dựng từ Common
      (Button, Badge, Collapsible, Tooltip, Separator…), để role mới của omp vẫn ra dáng uic. Giữ `KINDS` khớp.
- [x] Hiệu ứng: `spinner.style`, `shimmer`, `transition`/`motionKey` (tắt khi reduced-motion), `aria`.
- [ ] Xoá `res/webview/omp2/tspView.js`/`.css` và cờ renderer; sửa `.vscodeignore` nếu cần.
- [x] `scripts/omp-tsp-probe.py --report` (đang đọc thuộc tính từ tspView.js) → đọc từ component mới;
      `scripts/omp-tsp-preview.js` chụp snapshot qua trang `omp` để so ảnh với Claude UI.
- [x] Cập nhật CLAUDE.md (mục OMP tabs), `docs/OMP_TSP_CHECKLIST.md`, `docs/CLAUDE_UI.md`.
- [ ] Chạy lại toàn bộ kịch bản trong `OMP_TSP_CHECKLIST.md` (25 lệnh slash, chat dùng đủ tool, `/git`, plan mode,
      `--approval-mode always-ask`, `--resume`).

### Còn lại (2026-11-29, sau commit `b66deaa`)

Kiểm thật (chưa làm được bằng preview):
- [ ] Chạy thử tab OMP2 UI trong VS Code thật (F5 / Reload Window): gửi tin, stream, steering, Esc, gõ tiếng Việt (IME),
      dán ảnh, kéo file từ Explorer (`@mention`), link mở file đúng dòng, Alt+H/L nhường omp, restore sau reload
      (`--resume`), Agent mode toggle, omp thoát → Restart.
- [ ] Chạy lại toàn bộ kịch bản `OMP_TSP_CHECKLIST.md` trên tab OMP2 (mục Đợt 5 ở trên).
- [ ] Kiểm tab Claude UI không vỡ sau các thay đổi dùng chung: trang Settings (`settings-sidebar.css`), `/rewind`,
      `/mcp`, `/config`, `/help` (`panel.css`), markdown có mermaid và HTML (DOMPurify trong TextBlock),
      Bash card (`liveOutput`), SettingsTab (`description`).
- [ ] Windows (OSC 877, đường dẫn ảnh/@mention) — chưa thử.

Tool card còn dùng card chung (dữ liệu omp gửi không khớp card Claude; cần probe lấy cấu trúc thật trước):
- [ ] `omp.tool.wait` → Poll.vue.
- [ ] `omp.tool.ask` / `omp.tool.answer` → AskUserQuestion.vue.
- [ ] `read` nhiều file → một ToolMessageWrapper, mỗi file một hàng ToolFilePath + FileIcon.
- [ ] `task` nhiều subagent → card task với mỗi subagent là KAgent.
- [ ] eval đang chạy: `liveOutput` (đã có prop, chưa thấy snapshot eval đang chạy để kiểm).

HUD / màn thiếu dữ liệu để kiểm:
- [ ] `omp.hud.compaction`, `omp.hud.downloads`, `omp.hud.judge` → pill riêng (spinner/meter mảnh) khi có snapshot.
- [ ] `/jobs` có job đang chạy (mới thấy trạng thái rỗng), menu (`kind menu`) đang mở, plan review dài có mục lục
      nhiều cấp — probe thêm rồi chụp lại.

Dọn dẹp / tách code:
- [ ] ChatPage dùng chung `omp/useFollow.ts` (chuyển sang `composables/useFollowScroll.ts`) — chưa làm vì phải giữ đúng
      hành vi cuộn của ChatPage, cần chạy thật để so.
- [ ] Tách `ChatLayout.vue` / `ChatInputFrame.vue` dùng chung cho ChatPage và OmpPage (hiện OmpPage tự dựng khung
      `.full-input-box` và layout theo class của uic).
- [ ] Đo hiệu năng khi omp stream nhiều ops (so với tspView).
- [ ] Xoá `res/webview/omp2/tspView.js`/`.css`, tab `omp2` và menu "OMP UI" — chờ người dùng quyết.

## Để lại cho người làm

- Tách ChatInputBox/ButtonArea/tool card khỏi runtime Claude thế nào (props thuần hay context rút gọn).
- Cấu trúc thư mục trong `webview-ui/claude/src/` (gợi ý: `omp/` cho store, transport, registry, component riêng).
- Cách đo hiệu năng khi omp stream nhiều ops (so với tspView).
- Windows (OSC 877) không đổi vì nằm ở engine.

## Phụ lục: role omp gặp trong 117 snapshot (omp 19.2.1)

```
omp.actions omp.agents.prompt omp.app.git omp.app.git.acts omp.app.git.bar omp.app.git.body
omp.app.git.branch omp.app.git.changes omp.app.git.commit omp.app.git.count omp.app.git.diff omp.app.git.file
omp.app.git.files omp.app.git.foot omp.app.git.head omp.app.git.main omp.app.git.path omp.app.git.sechead
omp.app.git.sechead.on omp.app.git.side omp.app.git.stat omp.app.git.summary omp.app.git.title
omp.app.git.toggle omp.app.git.tools omp.app.git.where omp.app.ibtn omp.app.qbtn omp.app.seg
omp.approval.choice omp.approval.choices omp.approval.details omp.approval.title omp.ask.card
omp.ask.card.body omp.ask.card.head omp.ask.card.tag omp.ask.field omp.ask.legend omp.ask.open omp.ask.option
omp.ask.options omp.assistant omp.btn omp.btw.note omp.btw.note.head omp.btw.note.question omp.btw.note.tag
omp.btw.note.tool omp.btw.note.tools omp.btw.note.turn omp.composer.bar omp.composer.chip omp.composer.chips
omp.composer.context omp.composer.effort omp.composer.extras omp.composer.fact omp.composer.line
omp.composer.model omp.composer.send omp.composer.stop omp.composer.usage omp.context omp.context.room
omp.context.summary omp.context.used omp.editor omp.editor.ask.approval omp.hook-editor.head
omp.hook-editor.line omp.hook-editor.title omp.hotkeys.group omp.hotkeys.table omp.hud omp.hud.activity
omp.hud.compaction omp.hud.downloads omp.hud.judge omp.hud.pill omp.hud.seg omp.hud.status omp.hud.todo
omp.info.column omp.info.context omp.info.contextHead omp.info.copy omp.info.copy.ic omp.info.field
omp.info.group omp.info.identity omp.info.kv omp.info.label omp.info.note omp.info.nums omp.info.stats
omp.info.total omp.job.tile omp.job.tile.dot omp.job.tile.head omp.job.tile.title omp.job.tiles
omp.jobs.empty omp.jobs.empty.note omp.jobs.empty.title omp.notice.info omp.notice.warning omp.overlay
omp.overlay.hints omp.overlay.hook-editor omp.overlay.hotkeys omp.overlay.jobs omp.overlay.planReview
omp.overlay.report omp.overlay.sessionInfo omp.overlay.usage omp.picker.title omp.plan.approve omp.plan.body
omp.plan.doc omp.plan.dock omp.plan.toc omp.plan.toc.depth0 omp.prefs.preview.status omp.prefs.search
omp.queue omp.queue.edit omp.queue.item omp.report.body omp.run omp.run.foot omp.run.state omp.run.time
omp.select omp.stats omp.statsNotice omp.status omp.status.context_pct omp.status.cost omp.status.git
omp.status.model omp.status.path omp.status.session_name omp.status.token_total omp.task.assignment
omp.thinking.live omp.thinking.spin omp.toast.status omp.tool.answer omp.tool.ask omp.tool.bash
omp.tool.bash.command omp.tool.bash.command-tool omp.tool.bash.command-tool.head omp.tool.bash.output
omp.tool.context omp.tool.edit omp.tool.eval omp.tool.eval.input omp.tool.eval.output omp.tool.file
omp.tool.read omp.tool.task omp.tool.todo omp.tool.wait omp.tool.write omp.tray omp.turn.copy omp.turn.usage
omp.usage omp.usage.activity omp.usage.activity.foot omp.usage.body omp.usage.dot omp.usage.footnote
omp.usage.footnote.k omp.usage.head omp.usage.label omp.usage.legend omp.usage.pct omp.usage.provider
omp.usage.provider.head omp.usage.provider.name omp.usage.quotas omp.usage.reset omp.usage.section
omp.usage.section.meta omp.usage.section.title omp.usage.stat omp.usage.stat.label omp.usage.stat.sub
omp.usage.stat.value omp.usage.stats omp.usage.turn omp.usage.window omp.usage.windows omp.user omp.user.time
omp.user.tool omp.user.tools omp.welcome omp.welcome.lockup omp.welcome.logo omp.welcome.mark omp.welcome.tip
omp.welcome.tip-icon omp.welcome.tip-text omp.welcome.version omp.welcome.wordmark omp.working
omp.working.label omp.working.sep omp.working.stop
```
