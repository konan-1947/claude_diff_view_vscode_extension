# Checklist OMP tab: thuộc tính omp gửi và những gì tspView vẽ

Kiểm lần đầu 2026-11-28, làm xong 2026-11-29, trên omp 19.2.1 (model DeepSeek V4.1 Flash), bằng
`scripts/omp-tsp-probe.py --report`.

Kịch bản đã chạy:
- 25 lệnh slash: `/usage /context /hotkeys /session /settings /tree /agents /extensions /mcp /skills /model /jobs
  /changelog /tools /todo /debug /stats /marketplace /plugins /memory /hub /effort /resume /dirs /modelpreset`.
- Một lượt chat dùng read / edit / write / bash (thành công + lỗi) / eval / todo / task (subagent) / ask, thinking
  mức high, gửi tin khi đang chạy (steering) + Esc, đính kèm ảnh, `/btw`, dán `@file`.
- Kịch bản bổ sung: `/git`, `/skills` (gõ tìm), `/mcp`, `/loop` (bật rồi tắt), `/goal`, eval ném lỗi
  (traceback), plan mode (`/plan` → plan review → `/plan-review`), `--approval-mode always-ask` (hộp xin quyền
  bash), `--resume <id>`.

Kết quả lần chạy cuối: omp dùng 42 loại node, không loại nào ngoài `KINDS`, không dùng `rows` thay thế. `--report`
chỉ còn liệt kê các thuộc tính cố ý bỏ qua (mục 4).

Kiểm lại sau mỗi lần omp lên bản: chạy lại probe với `--report`, rồi
`node scripts/omp-tsp-preview.js <snap.json> out.png` để xem ảnh.

## 1. Sai hoặc thiếu người dùng thấy được

- [x] **`elapsed.stopped`** — tool đã xong hiện thời gian cố định, không đếm tiếp.
- [x] **`editor.ghost`** — gợi ý chữ mờ của omp hiện trong ô nhập (thay placeholder khi ô trống).
- [x] **`agent`** — card subagent có badge, mức thinking, dòng stats (tool, request, token, context, chi phí,
      thời gian), `retry`, tooltip nội dung giao việc (`hovercard`), gập/mở, và tool đang chạy (`agent.tool`).
- [x] **`tool.href`** — tên file trên card Edit/Write bấm mở được, nhảy tới dòng nếu `target` có `:N`.
- [x] **`button.href`**, span có `href` — mở qua host: file vào editor, URL ra trình duyệt.

## 2. Nội dung lệnh slash

- [x] **`meter.parts` / `marks` / `total` / `size`** — `/context` có thanh chia theo loại (màu theo
      `token`, phần buffer kẻ sọc), mốc auto-compact, tổng; vạch context ở ô nhập có mốc 85% và "/ 1M".
- [x] **`chart`** — `spark` (tooltip từng ngày) và `heatmap` 53 tuần (nhãn tháng/thứ, tooltip, summary) của
      `/usage`, `/stats`.
- [x] **`picker.columns`** — hàng tiêu đề cột; cột ẩn theo `priority` khi hẹp; giá trị theo `format`.
- [x] **`picker.items[].chips` / `badges` / `tone` / `node`** — chip vai trò (chip đang bật vẫn hiện khi hẹp),
      nhãn, màu, kiểu node của `/tree`.
- [x] **`picker.layout`** (`rows` / `cards` / `tree`), **`total`**, **`hits`** (tô đoạn khớp), **`subtitle`**.
- [x] **`prefs.rows[].defaultLabel`** (hiện "Default: …" khi đã đổi), **`control.mono`**.

## 3. Chi tiết hiển thị

- [x] `text.lines` (cắt N dòng), `code.numbers` (số dòng).
- [x] Tô màu cú pháp cho `code` và `diff` bằng Monaco `colorize` (nạp lười). `shell` giữ màu theo segment omp gửi.
- [x] `shell.preview` (gọn 6 dòng, bấm để mở), `image.h` / `image.max` (`ch`, `lines`).
- [x] `button.keys` (phím tắt trên nút), `kbd` hiện tên phím gọn (esc, ⏎, ↑…).
- [x] `md.stream` (con trỏ khi đang stream), `ansi.follow` (cuộn tới cuối).
- [x] `seg.priority` / `seg.min` — hàng facts tự ẩn mục ưu tiên thấp khi tràn (`fitStatus`).
- [x] `checklist.phases[].collapsed` — đã đọc cấu trúc; phase gập vẫn hiện tiêu đề + item (omp cũng hiện như vậy
      trong card todo).
- [x] `table.cols[].grow`, `kv.layout`, `tabs.variant`, `min` / `shrink`, `col.folded` (ô nhập thu lại còn
      dòng chữ khi omp đang hỏi).

## 4. Hiệu ứng, trợ năng, cố ý bỏ qua

- [x] `spinner.style` (dots, starburst… chạy theo frame), `shimmer.mode` / `palette` (dải sáng chạy theo màu).
- [x] `transition` / `motionKey` — node mới hiện có hiệu ứng ngắn; tắt khi `prefers-reduced-motion`.
- [x] `aria` → `aria-label`; `editor.sendable` (nút gửi mờ khi false), `editor.maxLines`.
- [x] Op `settle` — không cần xử lý: stream kết thúc bằng `set stream:false`.
- Cố ý bỏ qua (ghi trong comment ở `tspView.js`, `--report` vẫn liệt kê):
  - `tool.targetKind` — engine dùng để lấy snapshot cho DiffManager.
  - `shell.replayEpoch` / `liveOrigin` / `steps` — timeline phát lại lệnh shell của omp.
  - `doc.edit` / `comment` / `comments` — sửa và comment trong plan review đi qua phím của omp (double-click /
    bôi chữ để comment chưa có giao diện chuột).

## 5. Kịch bản bổ sung — kết quả

- [x] `/git` — vẽ được (diff, staging, commit composer); icon thanh công cụ thành codicon.
- [x] Plan mode — overlay plan review có mục lục, tài liệu markdown, nút Approve tách đôi với menu (Approve and
      execute / compact / keep), Save, Cancel. Lộ ra 3 loại node mới (`doc`, `buttons`, `menu`): đã vẽ và khai báo.
- [x] Hộp xin quyền (`--approval-mode always-ask`) — khung như hộp hỏi, lựa chọn Approve / Approve for session / Deny.
- [x] Eval ném lỗi — card đỏ, traceback hiện đầy đủ.
- [x] `/skills` tìm, `/mcp`, `/loop`, `/goal` — mở được, không có kind lạ.
- [x] Card user của omp 19.2 có `actions.hold` (copy, edit & retry…) — chuột phải mở menu.
- [ ] `/share`, `/collab` — không chạy vì sẽ đẩy phiên lên mạng.
- [ ] MCP server thật, cài skill từ registry — máy thử chưa có server / không muốn cài.

## Hạn chế của tab OMP

- [x] **Khôi phục sau reload cho mọi tab chat** (Claude UI + OMP): lưu trong workspaceState
      (`ai-cli-diff-view.chatTabs`) cùng bố cục chia pane. Tab OMP dò session id từ file phiên omp (đã thử: tìm đúng
      id, `omp --resume <id>` mở lại đúng cuộc trò chuyện). Tab terminal không giữ (shell không khôi phục được).
- [x] Icon: tên icon omp → codicon (~140 tên), còn lại ký tự thay thế.
- [x] Ảnh dán: file quá 24 giờ trong `os.tmpdir()/ai-cli-diff-view-omp/` bị xoá khi mở tab OMP.
- [x] Kéo file từ Explorer: dán thành `@đường-dẫn` (omp nhận như nhắc file).
- [ ] Windows: đường OSC 877 chưa thử (để sau theo yêu cầu).
- [ ] Chưa kiểm trong Extension Development Host (F5): giao diện thật, focus, phím tắt, khôi phục sau reload thật.

## OMP2 UI (tab `ompv`, vẽ bằng Vue của Claude UI)

Cùng engine, cùng `KINDS`; bộ vẽ là `webview-ui/claude/src/omp/`. Kiểm bằng `node scripts/omp-vue-preview.js` trên mọi
snapshot `/tmp/omp*/snap-*.json` (93 màn, 2026-11-29: không màn nào lỗi). `--report` giờ in hai danh sách: thuộc tính
tspView.js bỏ qua và thuộc tính OMP2 UI bỏ qua.

- [x] Chat, thinking, tool card (Bash có output trực tiếp, Edit, Write, Read, Todo, eval → REPL, task một subagent → Agent).
- [x] Câu hỏi / xin quyền (PromptFrame), notice, lỗi, toast, `/btw`, gợi ý `/` `@` (Dropdown).
- [x] Picker và các hộp giữa màn hình → panel trong khung ô nhập; `/settings` → trang Settings; `/git` lấp vùng chat.
- [ ] Card `wait`, `ask`, read nhiều file, task nhiều subagent vẫn là card chung (dữ liệu omp gửi không khớp card Claude).
- [ ] Chưa chạy thử trong VS Code thật (gõ tiếng Việt, dán ảnh, kéo file, Alt+H/L, reload, Agent mode).
- [ ] HUD compaction/downloads/judge, `/jobs` có job, menu đang mở: chưa có snapshot để kiểm.
- [ ] Danh sách đầy đủ phần còn lại: mục "Còn lại" trong `docs/superpowers/specs/2026-11-29-omp-claude-ui-redesign-design.md`.
