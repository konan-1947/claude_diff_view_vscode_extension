# Agent mode kiểu Watch ("Agent mode 2") và menu Sessions

Ngày: 2026-12-03. Trạng thái: bản nháp chờ duyệt.

## 1. Mục đích

Người dùng chạy nhiều tab agent rời rạc (Claude UI, OMP, `claude` trong terminal) trong cùng một project.
Họ muốn **đọc chat bình thường**, không bị ngắt quãng, nhưng luôn biết mỗi tab đang làm gì và đã sửa gì —
giống panel subagent của Claude Code, nhưng ở cấp session (tab). Người vẫn là người điều phối; không có
agent điều phối agent.

Agent mode hiện tại (kiểu **Review**, như Cursor: accept/revert từng hunk, diff tự mở) được giữ nguyên.
Thêm kiểu thứ hai, **Watch**: không accept từng hunk, chỉ xem diff; diff gắn với session đã gây ra nó, và tự
được coi là "đã xem" khi người dùng làm một việc cho thấy họ đã đi tiếp.

## 2. Mục tiêu, không làm, phản mục tiêu

**Mục tiêu**
- Setting chọn kiểu Agent mode: Review (mặc định, hành vi hiện tại) hoặc Watch. Đổi qua lại không cần reload.
- Menu **Sessions** trong hàng nút header của terminal: theo dõi mọi tab agent của project.
- Ở kiểu Watch: ghi nhận file nào do session nào sửa (theo turn), không tự mở diff, tự dọn diff theo tín hiệu
  "đã xem", xem file trong một tab của tab strip, ưu tiên preview cho file có preview.

**Không làm**
- Agent điều phối agent, gửi tin giữa các session, worktree, chạy đua nhiều agent.
- Xem lại turn cũ sau khi đã được coi là đã xem (không có sổ thay đổi theo turn — xem Approaches).
- Tóm tắt trạng thái bằng model (Haiku, …): tốn quota, chậm, có thể sai.

**Phản mục tiêu** (làm xong mà dính những điều này là hỏng)
- Diff hay tab tự bật lên giữa lúc người dùng đang đọc chat.
- Một thay đổi bị coi là "đã xem" và biến mất mà người dùng chưa làm gì cho thấy họ đã đi tiếp.
- Kiểu Review bị đổi hành vi.
- Hàng trong menu Sessions nhảy vị trí khi trạng thái đổi (memory "no layout shift").

## 3. Approaches

- **A. Dùng lại DiffManager (đã chọn).** Kiểu Watch dùng đúng cơ chế snapshot hiện tại; mỗi tín hiệu "đã xem"
  gọi cơ chế accept (dời snapshot = mốc so sánh mới, file rời khỏi pending). Thêm: bảng ghi nhận
  file → session/turn, việc tắt auto-open, UI chỉ đọc. Giữ nguyên phần đã ổn: lưu/khôi phục snapshot, EOL,
  burst, giới hạn kích thước.
- **B. Sổ thay đổi riêng theo session/turn.** Lưu before-image mỗi turn; cho xem lại turn cũ và xử lý sạch
  trường hợp hai session sửa cùng file. Bị loại: là hệ lưu trữ thứ hai song song với snapshot, phải viết lại
  khôi phục và burst; lợi ích duy nhất (xem lại turn cũ) người dùng chưa cần.
- **C. Diff so với git HEAD.** Bị loại: trộn code người viết với code agent viết (kiểu Orca).

Người dùng chọn A.

## 4. Setting

`ai-cli-diff-view.agentModeStyle`: `"review"` (mặc định) | `"watch"`. Sửa được trong Settings popover của
terminal (mục chung, cạnh Agent mode). Chỉ có hiệu lực **khi Agent mode đang bật**; ngoài Agent mode hành vi
luôn là Review như hiện nay.

Đổi setting khi Agent mode đang bật: áp dụng ngay cho thay đổi mới. Diff đang pending giữ nguyên (không bị
coi là đã xem, không bị xoá). Thoát Agent mode khi còn diff từ kiểu Watch: chúng vẫn là pending diff bình
thường và review được theo kiểu Review.

## 5. Menu Sessions (cả hai kiểu)

Một nút mới trong `#header-actions` (`src/terminal/terminalHtml.ts`, cạnh `btn-toggle-page` / ⓘ / ⚙),
mở một menu thả xuống. Tiêu đề nút có badge số session đang "Cần bạn".

**Session nào được liệt kê**
- Tab Claude UI và tab OMP của cửa sổ này (extension biết trực tiếp).
- Tab terminal đang chạy `claude`: ghép bằng `~/.claude/sessions/<pid>.json` (pid của `claude` là con
  cháu của pid shell trong PTY; Linux đọc `/proc/<pid>/stat`).
- Session `claude` khác có `cwd` nằm trong một workspace folder (ví dụ ở cửa sổ VS Code khác, terminal
  ngoài): liệt kê ở cuối, nhãn "ngoài cửa sổ này". Click không nhảy tab được, chỉ mở rộng timeline.
- Codex / Qwen / CLI khác trong terminal: không có dữ liệu session, không liệt kê (file chúng sửa thuộc
  nhóm "Không rõ session", mục 6).

**Mỗi session đúng 3 dòng, chiều cao cố định**
1. Biểu tượng trạng thái, tên tab, thời gian ở trạng thái hiện tại.
2. Đang làm gì: đang chạy → tool hiện tại + đối số ngắn (`Edit diffManager.ts`, `Bash npm run compile`);
   cần bạn → lệnh/câu hỏi đang chờ; xong → câu đầu của câu trả lời cuối. Có subagent đang chạy thì
   thay bằng/thêm `↳ N subagent: <mô tả>` (dữ liệu: `<sessionId>/subagents/*.meta.json` hoặc sự kiện SDK).
3. Ảnh hưởng tới code: số file + `+/−` còn pending do session này sửa (chỉ kiểu Watch; ở kiểu Review dòng này
   là số file pending chung của tab nếu biết, nếu không để trống — giữ chiều cao).

**Trạng thái**: Cần bạn (vàng), Đang làm, Xong chưa xem (đã xong từ lúc tab không được focus), Idle đã xem (mờ),
Lỗi/đã thoát (đỏ). Thứ tự hàng = thứ tự tab, **không sắp xếp lại** theo trạng thái. Không dùng dấu " · ".

**Tương tác**: click hàng → focus tab đó; mũi tên → mở rộng timeline vài bước gần nhất (dùng lại
`SubagentDetail`/kiểu hiển thị tool row của uic nếu hợp); click dòng 3 → mở các file của session (mục 7).

**Nguồn trạng thái**
| Loại tab | Trạng thái, đang làm gì | Cần bạn |
|---|---|---|
| Claude UI | sự kiện của `ClaudeAgentService` trong extension | chính xác (permission request, AskUserQuestion) |
| OMP | `TspEngine` (`omp.working`, tool card) | prompt / question của omp |
| `claude` trong terminal / ngoài cửa sổ | `status` busy/idle trong `~/.claude/sessions/*.json` + đuôi transcript `~/.claude/projects/<proj>/<sessionId>.jsonl` | ước đoán: `tool_use` chưa có `tool_result` sau vài giây |

`~/.claude/sessions` và định dạng transcript là chi tiết nội bộ của Claude Code (không phải API công bố):
đọc phòng thủ, sai định dạng thì session hiện trạng thái "không rõ" chứ không lỗi.

## 6. Kiểu Watch: ghi nhận, không tự mở, "đã xem"

**Ghi nhận file → session.** Mỗi lần một session ghi file, lưu `{ file, sessionKey, turn, at }`
(sessionKey = id tab, hoặc sessionId Claude cho session ngoài cửa sổ). Nguồn:
- Claude UI: `ClaudeSdkService.snapshotBeforeWrite` (PreToolUse) — cần biết tab sở hữu.
- OMP: `TerminalSessionStore.ompBeforeWrite` — đã theo từng tab.
- `claude` terminal / ngoài cửa sổ: `tool_use` Edit/Write/MultiEdit/NotebookEdit trong transcript, ghép
  với lần ghi mà watcher thấy theo đường dẫn và thời gian.
- Ghi không qua tool sửa file (Bash: formatter, codegen, `sed`, `npm install`; tool OMP ngoài `WRITE_TOOLS`):
  nếu lúc đó **đúng một** session đang chạy thì gán cho session đó; không thì "Không rõ session". Ghi của
  subagent gán cho session cha.
- Không ghép được: nhóm **"Không rõ session"**.
Một file có thể thuộc nhiều session. Bảng ghi nhận **luôn được ghi** (cả kiểu Review và ngoài Agent mode), chỉ
khi có lần ghi file, đi cùng `scheduleSave()` đã coalesce của snapshot; nhờ vậy chuyển sang Watch thì diff
pending sẵn có vẫn biết thuộc session nào. Lưu cùng snapshot (workspace state) để sống qua reload.
Hai cửa sổ VS Code cùng workspace cùng ở Watch: mỗi cửa sổ đều thấy và dọn theo session của cửa sổ kia — chấp nhận.

**Không tự mở.** Khi Agent mode kiểu Watch: watcher vẫn bắt thay đổi và tạo snapshot như cũ, nhưng không
auto-open (bỏ qua `AutoOpenQueue`), `autoRouteTab` không mở preview diff, không thông báo cap. Chỉ cập nhật
menu Sessions, Changes panel, Pending Files.

**Tín hiệu "đã xem"** — với một session S, áp dụng cho các file mà lần ghi gần nhất của S xảy ra *trước*
thời điểm tín hiệu. "Áp dụng" = gọi cơ chế accept nguyên file của DiffManager (snapshot := nội dung hiện tại,
file rời pending nếu không còn thay đổi), nhưng **không** đóng/mở editor như `cleanup()` của kiểu Review.
1. Người dùng gửi tin nhắn mới trong S (Claude UI: gửi từ composer; OMP: Enter gửi tin / node `omp.user` mới;
   `claude` terminal: dòng `user` mới không phải `tool_result` trong transcript). **Chỉ tính khi S đang idle**
   lúc gửi (tin mở ra turn mới). Tin gửi chen vào turn đang chạy (steer, queue) không phải tín hiệu; tin trong
   hàng đợi cũng không thành tín hiệu khi được giao sau đó.
2. Commit: dòng reflog `commit:` (mở rộng `gitBranchWatcher`; không đụng logic pull/merge/rebase/reset hiện có).
   Theo từng file, không theo session: với mỗi file pending nằm trong commit, snapshot := nội dung file ở HEAD,
   bất kể session nào đã sửa (kể cả "Không rõ session"). File không có trong commit không bị đụng tới.
   Commit một phần (working tree vẫn khác HEAD): file còn pending và giữ nguyên các session đã ghi nhận.
3. Nút **"Đã xem"** trên một file hoặc cả session (cả nhóm "Không rõ session").

Không phải tín hiệu: mở diff/preview, bấm Allow một quyền giữa turn, đóng tab, session idle.

Trường hợp hai session cùng sửa một file: "đã xem" của S dời mốc cả file, nên phần session khác sửa trước đó
cũng thành đã xem. Chấp nhận (quyết định đã thống nhất). Bảng ghi nhận bỏ mục của session khác cho file đó
nếu lần ghi của họ trước thời điểm tín hiệu.

Revert: không có accept/reject theo hunk. Giữ "Revert file" như một hành động trong menu ⋯ của tab file
(lựa chọn của người viết, xem mục 9).

## 7. Xem file trong kiểu Watch: tab trong tab strip

Thay vì popup preview trên terminal (hành vi Agent mode hiện tại, `DESIGN_AGENT_MODE_LAYOUT.md`), mọi lần
mở file trong Agent mode kiểu Watch mở một **tab file** trong tab strip của terminal, cạnh các tab chat. Phạm vi
"mọi lần mở" đúng bằng phạm vi popup preview đang bắt hôm nay (`autoRouteTab`, ngoại lệ `openBeside` giữ
nguyên), cộng click trong menu Sessions. Muốn sửa tay: ⋯ → Open in editor, hoặc mở bên cạnh như hiện nay.
- Kind mới, ví dụ `kind: 'file'`. Một tab cho mỗi file; mở lại file đã có tab thì focus tab đó.
- Nội dung:
  - File có preview (`getPreviewKind`: markdown, mermaid, image/svg, csv/tsv): hiện **preview** trước; nếu file
    còn pending có nút chuyển sang **Diff**.
  - File code: còn pending → diff chỉ đọc (Monaco, như aggregate diff, không nút accept/reject hunk);
    không pending → code chỉ đọc.
  - Nội dung cập nhật trực tiếp khi agent tiếp tục sửa file.
- Đầu tab có hàng nhỏ: tên session đã sửa file (nếu biết), nút "Đã xem", nút chuyển Preview/Diff, menu ⋯ (Revert file,
  Open in editor).
- Ràng buộc kiến trúc: `.term-pane` không bao giờ đổi parent (`paneLayout.js`); pane của tab file theo cùng quy tắc.
  Tab file được kéo vào split group như các tab khác.
- Tab file chỉ tồn tại trong Agent mode kiểu Watch, chỉ sống trong webview Agent mode (không lưu vào
  `TerminalSessionStore`): thoát Agent mode hoặc đổi sang Review thì đóng hết; không khôi phục sau reload.

## 8. Kiểu Review

Không đổi gì, ngoài việc menu Sessions cũng có mặt.

## 9. Để người xây quyết

- Biểu tượng nút Sessions, màu, chữ; cách hiển thị timeline mở rộng.
- Ngưỡng "vài giây" để đoán "Cần bạn" với `claude` terminal; tần suất đọc registry/transcript (gợi ý: fs.watch
  + `coalesce()`, không poll dày).
- Định dạng lưu bảng ghi nhận; cách mở rộng `SnapshotState` sao cho dữ liệu cũ vẫn khôi phục được.
- Có hay không giữ "Revert file" (mặc định: giữ, trong menu ⋯).
- Changes panel ở kiểu Watch có nhóm theo session hay không (gợi ý: nhóm theo session, cùng nguồn với menu).
- Mọi refresh UI đi qua `coalesce()`; không postMessage/lưu theo từng file trên đường watcher (perf #37).
