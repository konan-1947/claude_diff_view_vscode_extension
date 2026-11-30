# OMP2 UI — checklist test chức năng omp

Danh sách lấy trực tiếp từ omp v19.2.1 (menu `/` và `/hotkeys`), ngày 2026-11-30. Test trong tab **OMP2 UI** (`+` → OMP2 UI). Với mỗi mục: chạy lệnh, xem giao diện có hiện đúng không (picker, panel, thẻ tool, thông báo), thao tác bằng chuột lẫn bàn phím, rồi bấm Esc hoặc Close xem có thoát gọn không.

Ký hiệu: ⚠ là lệnh có tác dụng thật khó hoàn tác (xoá, đăng xuất, công khai ra ngoài, commit, thoát…), nên thử trong một repo nháp.

Chỗ ghi lỗi: thêm dòng `> lỗi: …` ngay dưới mục.

## 1. Giao diện chung của tab

- [ ] Mở tab mới: màn chào **Full** (logo π, phiên bản, mẹo, khung nhập ở giữa)
- [ ] Kéo pane thấp lại: tự chuyển sang màn chào **Gọn** (một dòng ở góc trên, khung nhập ở đáy), không có thanh cuộn
- [ ] Mở một picker khi chat còn trống: màn chào Gọn, picker nằm ngay dưới dòng tiêu đề, không tràn khỏi khung
- [ ] Đổi cỡ chữ trong Settings → "Claude UI appearance": cả trang to/nhỏ theo, không bị tràn
- [ ] Đổi theme (sáng/tối, preset màu): chữ và khung đổi màu theo
- [ ] Reload cửa sổ VS Code: tab OMP2 mở lại đúng phiên cũ (`omp --resume`)
- [ ] Bật/tắt Agent mode: phiên vẫn chạy, không mất hội thoại
- [ ] Kéo tab vào chia đôi pane (split), rồi gộp lại: tab không bị tải lại
- [ ] omp thoát (`/exit`): hiện "omp exited", bấm Restart chạy lại được
- [ ] Bấm vào link file trong hội thoại: mở file trong editor đúng dòng; link URL mở trình duyệt
- [ ] AI sửa file: file hiện trong Pending Files, diff đúng (snapshot trước khi ghi)

## 2. Khung nhập

- [ ] Gõ và gửi (Enter); xuống dòng (Shift+Enter / Alt+Enter)
- [ ] Gõ `/`: menu lệnh hiện ra, lọc theo chữ gõ, Tab/Enter chọn
- [ ] Gõ `@`: gợi ý đường dẫn file, Tab chèn
- [ ] Kéo file từ Explorer vào: thành `@đường-dẫn`
- [ ] Dán ảnh (Ctrl+V) hoặc kéo ảnh vào: ảnh được đính kèm
- [ ] `!lệnh`: chạy bash, kết quả vào hội thoại; `!!lệnh`: chạy nhưng không đưa vào ngữ cảnh
- [ ] `$code`: chạy Python trong kernel dùng chung; `$$code`: không đưa vào ngữ cảnh
- [ ] `#` / `#chữ`: menu thao tác prompt (copy / undo / di chuyển con trỏ)
- [ ] `#123`: tham chiếu issue/PR GitHub
- [ ] Bấm vào nút tên model trên khung nhập: mở bộ chuyển model nhanh (như Alt+P)
- [ ] Nút effort (Auto) và nhánh git trên khung nhập: bấm được, hiện đúng
- [ ] Vòng tròn % ngữ cảnh cạnh nút gửi: cập nhật sau mỗi lượt
- [ ] Gửi khi AI đang chạy: tin nhắn vào hàng chờ (queue), hiện phía trên khung nhập

## 3. Phím tắt (`/hotkeys`)

- [ ] `up down left right` — Move cursor / browse history (↑ when empty)
- [ ] `alt+left alt+right` — Move by word
- [ ] `ctrl+a home` — Start of line
- [ ] `ctrl+e end` — End of line
- [ ] `enter` — Send message
- [ ] `shift+enter alt+enter` — New line
- [ ] `ctrl+w alt+backspace` — Delete word backwards
- [ ] `ctrl+u` — Delete to start of line
- [ ] `ctrl+k` — Delete to end of line
- [ ] `alt+shift+l` — Copy current line
- [ ] `alt+shift+c` — Copy whole prompt
- [ ] `tab` — Path completion / accept autocomplete
- [ ] `escape` — Cancel autocomplete / interrupt active work
- [ ] `ctrl+c` — Clear editor (first) / exit (second)
- [ ] `ctrl+d` — Delete char forward (with draft) / exit (empty prompt)
- [ ] `ctrl+z` — Suspend to background
- [ ] `alt+l` — Reset terminal display
- [ ] `shift+tab` — Cycle thinking level
- [ ] `ctrl+p` — Cycle role models (slow/default/smol)
- [ ] `shift+ctrl+p` — Cycle role models (backward)
- [ ] `alt+p` — Select model (temporary)
- [ ] `alt+m` — Select model (set roles)
- [ ] `alt+shift+p` — Toggle plan mode
- [ ] `ctrl+r` — Search prompt history
- [ ] `ctrl+o` — Toggle tool output expansion
- [ ] `ctrl+shift+o` — Toggle tool activity visibility
- [ ] `alt+o` — Pick an extension link on screen by its tag; press again to browse the whole transcript
- [ ] `alt+h` — Hide/show a pending ask question
- [ ] `n alt+n` — Add or edit a note on an ask option
- [ ] `ctrl+enter ctrl+q` — Approve a pending tool call
- [ ] `ctrl+t` — Toggle thinking block visibility
- [ ] `ctrl+g` — Edit message in external editor
- [ ] `alt+g` — Open a local:// file in external editor
- [ ] `f5 alt+r` — Retry last failed assistant turn
- [ ] `ctrl+v` — Paste image or text from clipboard
- [ ] `Hold space` — Speech-to-text (push-to-talk): hold to record, release to transcribe
- [ ] `ctrl+l` — Start/stop live voice mode (/live)
- [ ] `alt+a / ctrl+s / double-tap left (empty editor)` — Open the agent hub
- [ ] `#<number>` — GitHub issue/PR reference (e.g. #3164 → pr:///issue://)
- [ ] `# / #<text>` — Prompt actions (copy / undo / move cursor)
- [ ] `/` — Slash commands
- [ ] `!` — Run bash command
- [ ] `!!` — Run bash command (excluded from context)
- [ ] `$` — Run Python in shared kernel
- [ ] `$$` — Run Python (excluded from context)

## 4. Lệnh `/`

### 4.1. Model và suy nghĩ

- [ ] `/model` — Switch model for this session
- [ ] `/switch` — Switch model for this session (same as Alt+P); accepts fuzzy ids, provider/id, @role, :level
- [ ] `/modelpreset` — Save and switch model presets (role models + thinking level)
- [ ] `/effort` — Set reasoning effort (thinking level, intelligence) for this session; Shift+Tab cycles levels
- [ ] `/fast` — Toggle fast service (OpenAI service_tier=priority or ultrafast, Anthropic speed=fast, Google priority)
- [ ] `/slow` — Toggle slow mode: flex tier on OpenAI/Google; on Anthropic, continue at low priority after the Claude session limit
- [ ] `/extended-context` — Toggle extended context windows
- [ ] `/setup` — Open provider setup
- [ ] `/login` — Login with OAuth provider
- [ ] ⚠ `/logout` — Logout from OAuth provider

### 4.2. Chế độ làm việc

- [ ] `/plan` — Toggle plan mode (agent plans before executing)
- [ ] `/plan-review` — Re-open the plan review for the latest plan (plan mode only)
- [ ] `/goal` — Toggle goal mode (persistent autonomous objective for this session)
- [ ] `/guided-goal` — Have the agent interview you in chat, then set up goal mode
- [ ] `/vibe` — Toggle vibe mode (direct persistent fast/good worker sessions; read-only toolset)
- [ ] `/loop` — Toggle loop mode. While enabled, the next prompt you send re-submits after every yield. Bound it with a count/duration, or gate it with `--until '<cmd>'` / `--while '<cmd>'` — the command's exit status decides whether the next iteration runs. Esc suspends the ongoing loop; /loop again to disable.
- [ ] `/prewalk` — Arm, restart, or cancel a one-shot model handoff
- [ ] `/advisor` — Toggle the advisor (a second model that reviews each turn and injects notes)
- [ ] `/autoresearch` — Toggle builtin autoresearch mode, or pass off / clear, or a goal message.
- [ ] ⚠ `/computer` — Toggle the native computer-use eval prelude for this session
- [ ] `/browser` — Toggle browser eval-prelude headless vs visible mode
- [ ] `/skillful` — Toggle listing available skills in the system prompt (session only)
- [ ] ⚠ `/live` — Start Codex-backed realtime voice mode
- [ ] `/pause` — Freeze all agents (main, subagents, advisor) until resumed
- [ ] `/force` — Force next turn to use a specific tool
- [ ] ⚠ `/forget-approvals` — Forget every file and folder approval Ask and remember has recorded

### 4.3. Phiên (session)

- [ ] `/new` — Start a new session
- [ ] ⚠ `/clear` — Clear the conversation context in place, keeping the session
- [ ] `/session` — Session management commands
- [ ] `/resume` — Resume a different session
- [ ] `/tree` — Navigate session tree (switch branches)
- [ ] `/branch` — Rewind to a previous message in a new session, keeping this one unchanged
- [ ] `/fork` — Fork this session, or open it in a multiplexer pane or window
- [ ] `/rename` — Rename the current session (omit title to generate)
- [ ] ⚠ `/move` — Move the current session to a different directory
- [ ] ⚠ `/wt` — Move this session into a new worktree, changes included
- [ ] `/pin` — Pin or unpin a session at the top of the resume list
- [ ] `/unpin` — Unpin a session from the top of the resume list
- [ ] ⚠ `/delete` — Delete the current session and start a new one
- [ ] `/compact` — Manually compact the session context
- [ ] `/handoff` — Compact in the background with a handoff summary (alias for /compact handoff)
- [ ] `/shake` — Drop heavy content from context (tool results, large blocks)
- [ ] `/fresh` — Reset provider stream state without changing the local transcript
- [ ] `/retry` — Retry the last failed agent turn
- [ ] `/restart` — Restart omp with the same launch flags, resuming this session and its running subagents
- [ ] ⚠ `/exit` — Exit the application
- [ ] ⚠ `/quit` — Quit the application

### 4.4. Agent, việc nền, ghi chú

- [ ] `/agents` — Open the agents hub (per-agent model, prewalk, and advisor)
- [ ] `/hub` — Open the live Agent Hub (subagents, including finished ones)
- [ ] `/tan` — Run a full background agent on tangential work
- [ ] `/jobs` — Show async background jobs status
- [ ] `/todo` — View or modify the agent's todo list
- [ ] `/btw` — Ask a side question, or browse this session's BTW history
- [ ] `/queue` — Queue a message for after the agent yields

### 4.5. Xem thông tin

- [ ] `/settings` — Open settings menu
- [ ] `/usage` — Show provider usage and limits
- [ ] `/context` — Browse context usage and detailed content
- [ ] `/stats` — Launch the local stats dashboard
- [ ] `/trace` — Open this session's trace in the stats dashboard
- [ ] `/hotkeys` — Show all keyboard shortcuts
- [ ] `/changelog` — Show changelog entries
- [ ] `/debug` — Open debug tools selector
- [ ] `/tools` — Show tools currently visible to the agent
- [ ] `/dirs` — List this session's workspace directories
- [ ] `/add-dir` — Add a workspace directory to this session (multi-root)
- [ ] `/remove-dir` — Remove a workspace directory from this session
- [ ] `/memory` — Inspect and operate memory maintenance

### 4.6. Mở rộng (MCP, plugin, skill)

- [ ] `/mcp` — Manage MCP servers (add, list, remove, test)
- [ ] `/extensions` — Open Extension Control Center dashboard
- [ ] `/plugins` — View and manage installed plugins
- [ ] `/marketplace` — Manage marketplace plugin sources and installed plugins
- [ ] `/skills` — Search, install, and update skills from the skills.omp.sh registry
- [ ] `/skill:<tên>` — Chạy một skill đã cài (máy này có 6 skill)
- [ ] `/reload-plugins` — Reload all plugins (skills, commands, hooks, tools, agents, MCP)
- [ ] `/ssh` — Manage SSH hosts (add, list, remove)

### 4.7. Git và code

- [ ] `/git` — Open the git UI (split diff viewer, staging, commit composer)
- [ ] ⚠ `/commit` — Commit only the changes this agent and its subagents made
- [ ] `/review` — Launch interactive code review (bundled)
- [ ] `/green` — Generate a prompt to iterate on CI failures until the branch is green (bundled)
- [ ] `/annotate` — Annotate a diff or text from a file, prompt, latest reply, or session (bundled)
- [ ] `/cleanse` — Detect and fix project diagnostics with weighted parallel subagents
- [ ] `/security` — Plan, run, inspect, import, and compare OMP-native security scans
- [ ] `/omfg` — Forge a TTSR rule from a complaint to stop a recurring behavior
- [ ] `/ratchet` — Build (or reuse) an eval for an LLM flow, then hillclimb it unattended
- [ ] `/init` — Generate AGENTS.md for current codebase

### 4.8. Xuất, chia sẻ, sao chép

- [ ] `/copy` — Pick text or code from the conversation to copy
- [ ] `/open` — Open the last link from the conversation in your browser (or pick one with /copy)
- [ ] `/local` — Open a session local:// file in $EDITOR (picker when no name given)
- [ ] `/export` — Export session to HTML file
- [ ] `/dump` — Copy session transcript to clipboard (and write LLM request JSON to tmp)
- [ ] ⚠ `/share` — Share session via an encrypted link (share server or secret gist)
- [ ] ⚠ `/collab` — Share this session live via a relay
- [ ] ⚠ `/join` — Join a shared collab session
- [ ] `/leave` — Leave the collab session
- [ ] ⚠ `/record` — Start or stop recording this screen to a replayable file (omp play)

## 5. Thẻ hiển thị trong hội thoại

- [ ] Tin nhắn người dùng: bong bóng, menu chuột phải (Copy message, Edit & resend)
- [ ] Trả lời của AI: markdown, code có tô màu, sơ đồ
- [ ] Khối suy nghĩ (thinking): thu gọn/mở được, Ctrl+T ẩn/hiện
- [ ] Thẻ Bash: output chạy trực tiếp, thu gọn/mở rộng (Ctrl+O)
- [ ] Thẻ Edit / Write: diff có tô màu, bấm tên file mở editor
- [ ] Thẻ Read, Grep/Find, Todo, Eval (REPL)
- [ ] Thẻ subagent (task một agent = thẻ Agent)
- [ ] Câu hỏi (ask): chọn đáp án, Alt+H ẩn/hiện, `n` thêm ghi chú
- [ ] Xin duyệt tool: Ctrl+Enter / Ctrl+Q duyệt, Esc từ chối
- [ ] Thông báo (notice), lỗi, toast tự ẩn
- [ ] Đang chạy: chỉ báo "working" và thời gian
- [ ] Lượt bị ngắt (Esc giữa chừng): hiển thị đúng, `/retry` / F5 chạy lại
