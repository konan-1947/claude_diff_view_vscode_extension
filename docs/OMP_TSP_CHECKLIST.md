# Checklist OMP tab: thuộc tính omp gửi nhưng tspView chưa vẽ

Kiểm ngày 2026-11-28 trên omp 19.2.1 (model DeepSeek V4.1 Flash), bằng `scripts/omp-tsp-probe.py`: 25 lệnh slash
(`/usage /context /hotkeys /session /settings /tree /agents /extensions /mcp /skills /model /jobs /changelog /tools
/todo /debug /stats /marketplace /plugins /memory /hub /effort /resume /dirs /modelpreset`), một lượt chat dùng
read / edit / write / bash (thành công + lỗi) / eval / todo / task (subagent) / ask, thinking mức high, gửi tin khi
đang chạy (steering) + Esc, đính kèm ảnh, `/btw`.

Kết quả: omp dùng 39 loại node, loại nào cũng vẽ được (không có `rows` fallback). Có 74 thuộc tính omp gửi mà
`res/webview/omp2/tspView.js` không đọc. Cách so: gom mọi `p.<key>` theo loại node từ `ops.jsonl`, đối chiếu với
các `p.<key>` mà `render()` (và `renderTool` / `renderPicker` / `renderPrefs` / `renderChecklist`) đọc.

Kiểm lại sau khi sửa: chạy lại probe với cùng kịch bản, rồi `node scripts/omp-tsp-preview.js <snap.json> out.png`
để xem ảnh.

## 1. Sai hoặc thiếu người dùng thấy được (ưu tiên cao)

- [ ] **`elapsed.stopped`** — lỗi: đồng hồ của tool đã xong vẫn đếm tiếp mãi (bộ đếm 1 giây cập nhật mọi
      `.tsp-elapsed`, không xét `stopped`). Ở: chân card Bash/Eval (`omp.run.time`), ô job của subagent.
      Sửa: có `stopped` thì hiện `fmtElapsed(stopped)` cố định, không gắn vào bộ đếm.
- [ ] **`editor.ghost`** — gợi ý chữ mờ của omp trong ô nhập (ví dụ "now add sub(a,b) to calc.py and rerun the
      check") không hiện. Vẽ sau con trỏ bằng màu placeholder.
- [ ] **`agent.stats` / `hovercard` / `badges` / `thinking` / `collapsible` / `collapsed`** — card subagent
      chỉ có tên, model, task. Thiếu: số tool, request, token, chi phí, thời gian (`stats.tools/requests/tokens/cost/took`,
      `contextLabel`), nhãn "background", mức thinking, nội dung giao việc (hovercard là một node `md`), gập/mở.
- [ ] **`tool.href`** — tên file trên card Edit/Write không bấm mở được. Cần message mới webview → host để mở file
      (`vscode.open` / `openPendingFile` nếu file đang pending).
- [ ] **`button.href`** — nút có link (dashboard `http://127.0.0.1:3847` của `/stats`, `/trace`) bấm không mở.
      Mở qua host (`vscode.env.openExternal`).

## 2. Thiếu nội dung trong lệnh slash (ưu tiên vừa)

- [ ] **`meter.parts` / `marks` / `total` / `size`** — `/context` chỉ có một thanh màu thay vì thanh chia theo
      loại (`parts[]: {value, token, label}`: system prompt, skills, tools…); vạch context ở ô nhập thiếu mốc
      "Auto-compact at 85%" (`marks[]: {at, icon, title}`).
- [ ] **`chart.kind` / `cells` / `cols` / `rows` / `tips` / `summary` / `token` / `size`** — heatmap hoạt
      động 53 tuần ("$33 · 1.7K requests · last 53 weeks") và sparkline của `/usage`, `/stats` đang vẽ thành vài
      cột. Cần vẽ theo `kind` (`spark`, heatmap `cells[][]` + nhãn `cols`/`rows` + tooltip `tips`).
- [ ] **`picker.columns[].head` / `format` / `priority` / `min`** — picker không có tiêu đề cột, không ẩn
      cột theo độ ưu tiên khi hẹp.
- [ ] **`picker.items[].chips` / `badges` / `tone` / `node`** — dòng trong `/model`, `/resume`,
      `/extensions` thiếu chip, nhãn, màu.
- [ ] **`picker.layout`** (`tree`), **`total`**, **`hits`** (đoạn khớp tìm kiếm), **`subtitle`** — chưa dùng.
- [ ] **`prefs.sections[].rows[].defaultLabel`** — `/settings` không hiện giá trị mặc định; **`control.mono`**
      không đổi sang font code.

## 3. Lệch hình nhỏ (ưu tiên thấp)

- [ ] `text.lines` — chữ phải cắt còn N dòng (mô tả việc của task: 2 dòng) đang hiện đầy đủ.
- [ ] `code.numbers` — không có số dòng; `code.lang` / `shell.lang` — không tô màu cú pháp.
- [ ] `shell.preview` — lệnh bash dài không gọn còn 6 dòng (`code` / `ansi` thì đã gọn qua `textBlock`).
- [ ] `image.h` / `image.max` (`{w: "12ch", h: "4lines"}`) — ảnh không theo kích thước omp yêu cầu.
- [ ] `button.keys` — nút không hiện phím tắt (`r`, `esc`, `enter`…).
- [ ] `md.stream` — không có dấu hiệu đang stream.
- [ ] `ansi.follow` — output dài không tự cuộn xuống cuối.
- [ ] `seg.priority` / `seg.min` — thanh trạng thái không biết mục nào ẩn trước khi hẹp (CSS đang ẩn cứng
      `omp.composer.extras` / `usage` dưới 480px).
- [ ] `checklist.phases[].collapsed` — phase đã gập vẫn hiện đủ item.
- [ ] `table.cols[].grow`, `kv.layout` (`grid`), `tabs.variant` (`segmented`) — bố cục phụ.
- [ ] `col.min` / `list.min` / `row.shrink` / `text.shrink` / `col.folded` — ràng buộc kích thước phụ.

## 4. Không cần làm (hiệu ứng, trợ năng)

- [ ] `spinner.style`, `shimmer.mode` / `palette` — kiểu spinner và hiệu ứng chữ đang chạy.
- [ ] `transition` / `motionKey` — animation khi node đổi chỗ.
- [ ] Op `settle` (120 lần trong phiên thử) — báo một node đã ngừng stream; view bỏ qua.
- [ ] `aria` — nhãn trợ năng cho icon/row/text.
- [ ] `editor.sendable`, `editor.maxLines` — omp tự xử lý khi gửi; chiều cao ô nhập đang giới hạn bằng CSS.

## 5. Chưa kiểm (cần chạy thêm kịch bản)

- [ ] Giao diện `/git` (split diff, staging, commit composer).
- [ ] `/share`, `/collab`, `/join`, `/loop`, `/goal`, `/guided-goal`, plan mode (`/plan`, `/plan-review`).
- [ ] Hộp xin quyền (omp mặc định tự duyệt): chạy với `--approval-mode always-ask` (`omp.editor.ask.approval`).
- [ ] Lỗi dạng stacktrace / trace của tool, lỗi provider, rate limit.
- [ ] MCP server thật (`/mcp` khi có server), skill registry (`/skills` tìm/cài).
- [ ] Các cấu trúc lồng sâu hơn mức đã so (items / rows / phases): ví dụ `agent.stats` đầy đủ, cell spans trong
      table, control của từng loại row trong `/settings`.

## Ngoài phạm vi thuộc tính (hạn chế đã biết của tab OMP)

- [ ] Reload cửa sổ mất tab (chưa lưu session id omp để `omp --resume <id>`).
- [ ] Windows: đường OSC 877 chưa thử.
- [ ] Chưa kiểm trong Extension Development Host (F5): giao diện, focus, phím tắt.
- [ ] Icon Nerd Font chỉ có ~50 ký tự thay thế trong `ICONS`; còn lại hiện `•` hoặc bị ẩn.
- [ ] Ảnh dán lưu ở `os.tmpdir()/ai-cli-diff-view-omp/`, chưa dọn.
- [ ] Kéo file từ Explorer chỉ dán đường dẫn dạng chữ (trừ ảnh).
