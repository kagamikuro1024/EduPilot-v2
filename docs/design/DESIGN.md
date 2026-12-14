# EduPilot — Product UI Design System

> Direction: **Red Thread / Academic Instrument**  
> Surface mode: **Operate**  
> Language: **Vietnamese-first**  
> Audience: Students, Teaching Assistants, Teachers, Admins  
> Product truth source: `PRD.md` (EduPilot v2, 2026-09-20)

---

## 0. Design thesis

EduPilot is not an ERP dashboard and not a chatbot with extra menus. It is a **classroom operating surface** that helps a student know the next useful learning action and helps a teacher know the next decision that requires human judgment.

The interface should feel like a precise academic instrument with a human red-pen signal running through it. The white surface carries the work; the red thread marks the current path, action, correction, or important state. Most content is black/ink, not colored.

### One-sentence product experience

**Open EduPilot, understand what matters now, complete one clear task, and move on.**

### What this direction refuses

- No generic SaaS hero-metric dashboard.
- No card wall.
- No card-inside-card.
- No glassmorphism.
- No gradient text.
- No decorative AI neon.
- No icon-only navigation for primary desktop tasks.
- No giant rounded rectangles everywhere.
- No shadows on static surfaces. Only floating layers use `--ep-shadow-popover`.
- No badges for information that can be plain text.
- No showing every filter/action/state at once.

---

## 1. Product hierarchy

EduPilot has four jobs. Every screen must clearly belong to one.

1. **Learn** — private AI chat, practice, library, calendar, personal progress.
2. **Discuss** — Hỏi đáp công khai (Threads), Verify, citations, public academic discussion.
3. **Operate class** — inbox/escalation, attendance, students, gradebook, grading, questions, documents.
4. **Understand system** — insights, analytics, observability, LLM/integration settings.

Do not make all four jobs equally visible to every role.

### Role entry points

#### Student
Primary question: **“Hôm nay mình nên làm gì?”**

Primary navigation:
- Hôm nay
- Chat riêng
- Hỏi đáp công khai
- Luyện đề
- Thư viện
- Lịch
- Kết quả của tôi

Student should not see admin concepts such as “confidence threshold”, “PII event”, “RAG”, “provider”, “fallback”, or “trace” unless a transparent explanation is needed.

#### Teacher / TA
Primary question: **“Việc nào đang cần tôi quyết định?”**

Primary navigation:
- Hôm nay
- Hộp thư hỗ trợ
- Sinh viên
- Điểm danh
- Sổ điểm
- Chấm bài
- Ngân hàng câu hỏi
- Tài liệu
- Lịch
- Lỗ hổng kiến thức
- Số liệu lớp học

Teacher-only / system tools live under **Hệ thống**:
- Observability
- Cấu hình LLM
- Tích hợp

#### Admin
Primary question: **“Hệ thống có đang vận hành đúng và an toàn không?”**

Primary navigation:
- Observability
- Cấu hình LLM
- Tích hợp
- Audit / health-related entry points when implemented

---

## 2. Navigation model

### Desktop shell

Use a stable, familiar app shell:

- Left sidebar: 216px expanded, 72px collapsed.
- Top utility bar: 56px.
- Main content max width depends on task:
  - Reading / forms: 960px.
  - Tables / gradebook / attendance: fluid, up to viewport width minus shell.
  - Side-by-side grading: full available width.
- Optional contextual right panel only when the task actually needs simultaneous context.

### Sidebar rules

The sidebar is not a decorative object. It is an index.

- White ground.
- One 1px vertical divider.
- Text labels remain visible in default desktop state.
- Current item: `--ep-surface-strong` background, ink text at weight 500 and an ink icon. No indicator bar.
- Group secondary routes under collapsible sections when there are too many items.
- Do not show counters unless they affect action priority. Example: Inbox `5` is useful; Documents `24` is not.

### Top bar rules

Only global utilities:
- Course selector.
- Command/search trigger (`⌘ K` or `/`).
- Notifications.
- Profile.

Do not duplicate route titles in the top bar.

### Mobile shell

- Bottom nav: maximum 5 primary destinations.
- Remaining routes behind “Thêm”.
- Top bar: course, page title, one most important contextual action.
- Tables become list/detail or horizontal scroll only when data comparison requires columns.

---

## 3. Visual world: Red Thread / Academic Instrument

### Visual metaphor

The logo retains the brand red. In the interface, red marks the primary action, urgency, errors, or deletion. Active navigation uses ink on `--ep-surface-strong`; verified states use green.

### Surface character

- Mostly light.
- Precise alignment.
- High contrast text.
- Thin rules.
- Small radii.
- Disciplined panels: each working region is one Panel on white (`--ep-canvas` = `--ep-surface` = `#FFFFFF`). Use a 1 px `--ep-panel-border` from 720 px; no frame below 720 px. No shadow. Put the region title outside the panel. No nested panels or KPI walls.
- Inside a Panel, use whitespace and 1 px rules before any further container.
- Use proximity before borders.
- Use hierarchy before color.

---

## 4. Color system

Use the exact RGB values for neutral and HUST brand colors. The 2026 HUST brand manual (pp. 4 and 6) defines red `#CE1628`, yellow `#F3C108`, black `#231F20`, and deep blue `#003366`.

### Core palette

| Token | Value | Use |
|---|---|---|
| `--ep-canvas`, `--ep-surface` | `#FFFFFF` | Page, panels, inputs, sidebar, top bar |
| `--ep-surface-subtle` | `#F5F5F5` | Row hover, table header, muted surfaces |
| `--ep-surface-strong` | `#EFEFEF` | Selected items, emphasis cells |
| `--ep-panel-border` | `var(--ep-rule)` | Panel edge |
| `--ep-ink`, `--ep-ink-2`, `--ep-ink-3` | `#231F20`, `#4D4D4D`, `#666666` | Primary, secondary and metadata text |
| `--ep-rule` | `#DEDEDE` | Decorative rules and borders |
| `--ep-control-border` | `#858585` | Control boundaries, at least 3:1 on adjacent surfaces |
| `--ep-primary`, `--ep-primary-hover`, `--ep-on-primary` | `var(--ep-red)`, `var(--ep-red-hover)`, `#FFFFFF` | Primary action and its label |
| `--ep-red`, `--ep-red-hover` | `#CE1628`, `#A81220` | Brand, urgent and destructive states |
| `--ep-red-soft` | `#FDEEF0` | Error notices and injection flags |
| `--ep-yellow`, `--ep-yellow-soft` | `#F3C108`, `#FDF4CF` | Attention markers, label backgrounds and selected excerpts |
| `--ep-green` | `oklch(49% 0.13 145)` | Verified / success |
| `--ep-amber`, `--ep-amber-text` | `oklch(63% 0.14 75)`, `#8A5A00` | Warning icons and warning text respectively |
| `--ep-blue` | `#003366` | Informational only |
| `--ep-selection` | `#DADADA` | Text selection |
| `--ep-focus` | `0 0 0 2px var(--ep-surface), 0 0 0 4px var(--ep-ink)` | Focus ring |

### Color rules

- Red is not a background theme. It is a signal.
- Aim for < 8% red area on ordinary application screens.
- Use `--ep-red-soft` only behind error notices and injection flags.
- Semantic colors never compete with the primary action. Set `--ep-primary` to change the primary fill without altering alert colors.
- Never use pure `#000` as body text.
- Do not paint the top bar or the sidebar red (unlike the school portal); red stays a signal (D28).
- Yellow is rare: at most 3 yellow elements in one viewport, each ≤ 24 px in one dimension (dot 8 px, bar 3 px, `--ep-yellow-soft` label). It means only "needs attention, not urgent" or "next / open".
- Yellow is never text, a lone icon or border, or a button fill. Use `--ep-ink` on `--ep-yellow-soft`.
- State color always comes with a word or symbol (§10.6): error uses `--ep-red` on `--ep-red-soft`; warning uses `--ep-amber-text` with an amber or yellow marker; success uses `--ep-green`.

---

## 5. Typography

### Family

Use one family across product UI:

```css
font-family: "Be Vietnam Pro", "Noto Sans", ui-sans-serif, system-ui, sans-serif;
```

Why:
- Designed for Vietnamese readability.
- Good numeral and diacritic clarity.
- Works for dense product UI without needing a decorative display face.

Load only weights `400`, `500`, and `600`. Use `-0.01em` tracking on `h1` only, except for join codes, check-in codes and the landing page.

### Fixed type roles

| Role | Size | Weight | Line height | Use |
|---|---:|---:|---:|---|
| Page title | 28px | 600 | 1.25 | One per route |
| Section title | 20px | 600 | 1.35 | Major groups |
| Item title | 16px | 500 | 1.4 | Rows / object titles |
| Body | 16px | 400 | 1.6 | Default text |
| UI label | 14px | 500 | 1.4 | Buttons / inputs / nav |
| Metadata | 13px | 400 | 1.45 | Time, source, helper state |
| Data emphasis | 24px | 600 | 1.15 | Only when a number is itself the task |

Rules:
- Do not use fluid/clamp typography in authenticated app surfaces.
- No uppercase eyebrow above page headings.
- Headings use sentence case.
- Prefer weight + spacing changes over adding more sizes.
- Table numerals should use `font-variant-numeric: tabular-nums`.

---

## 6. Spacing and rhythm

4px base scale:

```text
2, 4, 8, 12, 16, 20, 24, 32, 40, 48, 64, 80
```

Semantic use:
- `4`: icon/text micro gap.
- `8`: compact inline relation.
- `12`: control inner rhythm.
- `16`: row/item padding.
- `24`: related group gap.
- `32`: section internal gap.
- `48`: major section separation.
- `64`: large route separation.

Rules:
- More space above a heading than below it.
- Related items stay tighter than adjacent groups.
- Do not solve weak hierarchy by putting every group in a bordered box.

---

## 7. Shape and depth

### Radius

```css
--radius-xs: 4px;
--radius-sm: 6px;
--radius-md: 8px;
--radius-lg: 12px;
--radius-pill: 999px;
```

Usage:
- Buttons / inputs: 6–8px.
- Panels: `--ep-radius-lg` (12 px) — one Panel per working region.
- Tags/status chips: pill allowed.
- Outside Panels avoid 16–24px generic SaaS rounding.

### Shadow

No shadows on static surfaces. Menus, popovers, dialogs, drawers, and disabled-reason popovers have a 1 px border and `--ep-shadow-popover`:

```css
box-shadow: 0 4px 16px rgb(0 0 0 / .10);
```

No colored glow.

---

## 8. Iconography

- Use Lucide or Phosphor, one library only.
- Stroke: 1.7–2px.
- Default size: 18px.
- Icons support text; they do not replace labels for primary desktop navigation.
- Avoid emoji and Unicode symbols as functional icons.
- Use filled icon only for one or two strong states such as verified/notification unread when necessary.

---

## 9. Logo system

The EduPilot mark represents:
- an open learning path,
- a red teacher annotation stroke,
- forward guidance without replacing the teacher.

The mark should remain recognizable at 20px.

### Lockup

- Mark + `EduPilot` wordmark.
- Wordmark weight 650/700.
- Tight but readable tracking (`-0.02em`).
- Use ink wordmark + red mark on light surfaces.
- On red surface use white mark + white wordmark.

Do not put the logo inside a rounded-square tile.

Assets:
- `logo-edupilot.svg`
- `logo-edupilot-mark.svg`
- `favicon.svg`

---

## 10. Component vocabulary

The product should be built from a small reusable vocabulary. Do not create route-specific variants unless the shape expresses a genuinely new task.

### 10.1 AppShell

Contains sidebar, top bar, main scroll region, optional contextual panel.

States:
- Desktop expanded.
- Desktop collapsed.
- Tablet compact.
- Mobile bottom-nav.

### 10.2 PageHeader

Anatomy:
- Page title.
- No supporting sentence. At most one line of data meta (§23.2).
- Primary action on the right if route has a global primary action.
- Optional compact secondary action(s), maximum 2 visible. Layout and limits: §23.2.

Do not add a KPI row directly under every PageHeader by habit.

### 10.3 ActionList

Use for teacher “Hôm nay” and Inbox.

Anatomy:
- urgency/state marker,
- title,
- one-line context,
- time/source metadata,
- one direct action.

Rows are separated by rules, not cards. If a row opens a destination, its title is a link or button. Secondary actions and expanded steps are separate controls. Only red and amber urgency get a dot, on the title line.

### 10.4 DataTable

Use when comparison across rows/columns is core to the task.

Rules:
- Virtual tables scroll with the page. The editable Gradebook keeps its own scroll area. Headers stick below the top bar when the table fits; wide tables scroll horizontally and keep the first identifying column visible.
- Use a native link or button in the primary cell for an openable row. Menu and selection controls remain separate. A row without a destination has no chevron or opener.
- Regular tables show «Tải thêm» at the end. Virtual tables fetch near the end of the visible rows. On failure, preserve loaded rows and show «Chưa tải được» with «Thử lại».
- Row height 44–52px.
- Minimal vertical rules; usually none.
- Highlight current edited row with `surface-subtle`, not a box shadow.
- Bulk actions appear only after selection.
- Column filters live in a compact toolbar or popover.

### 10.5 InlineNotice

Use instead of a modal for most warnings/information.

Anatomy:
- icon,
- concise title/message,
- optional action.

Examples:
- Grade scheme not confirmed.
- PII was hidden.
- Answer key is excluded from student RAG.

### 10.6 StatusText / StatusChip

Omit default states from rows. Use plain neutral text with no dot; use a dot for red, amber, green, or blue. Use a pill only when a dense table needs it.

Examples:
- `Đã xác nhận` green dot.
- `Cần duyệt` amber dot.
- `Chưa xử lý` red dot.

### 10.7 SegmentedControl

Use for 2–4 mutually exclusive modes:
- Tuần / Tháng / Danh sách.
- Theo chủ đề / Thi thử.

Use the segmented control to filter one list. The selected item has a white fill and a visible control border on the subtle track.

### 10.8 Tabs

Use when switching views of the same object. The active tab has an ink underline; reserve the selected label's width so the row does not shift.
Example student profile: Tổng quan / Chuyên cần / Điểm / Hoạt động.

### 10.9 Field

Label above control.
Helper/error below only when needed.
Required state expressed in text or semantic marker, not only color.

Use `SettingRow` for inline settings: a label on the left, a control on the right, and no descriptive line. Use the native `Range` with a unit in `aria-valuetext`.

### 10.10 Drawer

Use for contextual review that should not destroy list position:
- Student quick profile.
- Thread verification details.
- Request trace detail in observability.

Desktop width 420–520px.
Mobile becomes full-screen sheet/page.

### 10.11 Dialog

Use only for protected/interruption tasks:
- destructive confirmation,
- PII channel decision,
- finalize grades,
- publish grades.

Do not use dialogs for basic edit forms.

### 10.12 Composer

Chat/thread composer is a distinct working surface.
- Maximum width 820px.
- One primary send action.
- Attach/source controls remain secondary.
- PII state appears inline above composer when triggered.
- The field is always a bordered, rounded box (1 px `--ep-rule`, `--ep-radius-lg`). Typing focus draws it as a 2 px `--ep-ink` line (border + inset); no red ring, because red around a text field reads as an error (P-11-157).
- In private chat the composer sits at the bottom of the frame, messages scroll above it, and both share one 820 px column.

### 10.13 Skeleton

Use shape-matched skeletons, not centered spinners.

### 10.14 Panel / PanelSection

`frontend/src/shared/ui/Panel.tsx` (D59 "disciplined panels"; a Server Component, pure CSS, 0 bytes of JS).

- One working region = ONE `Panel` on `--ep-canvas`. The region title (`h2.ep-section-title`) and the page `h1` sit OUTSIDE the panel.
- `Panel`: `as` `div | section`, `aria-label?`; no `padding` or `className`. From 720 px: white, 1 px `--ep-panel-border`, `--ep-radius-lg`, 24 px padding, and no shadow. `Split` may use flush content (§23.3).
- `PanelSection` (`title?` → `h3`, `action?`, `tone`): groups inside a panel. Two adjacent sections are separated by one 1 px `--ep-rule` plus `--ep-space-6` of whitespace; no border, shadow or radius of its own.
- `tone="strong"` is an emphasis cell (`--ep-surface-strong`, `--ep-radius-md`, no border, no shadow): only for key numbers or states, at most 3 per panel, never containing a `Panel` or `PanelSection`. 4+ side by side is a KPI wall.
- No `Panel` inside `Panel`, and none inside `Dialog` / `Drawer` / `Popover` (use `PanelSection`). Enforced by `ui-antipatterns.sh` check 22 (same file) and the DOM assertion `[data-ep-panel] [data-ep-panel]` = 0 in `e2e/panels.spec.ts` (across components).
- Inside a panel the roots of `DataTable`, `ActionList`, `Tabs` and `DefinitionList` have no border-top, shadow or radius. Rows are separated by rules and the table header uses `--ep-surface-subtle`. `Composer` keeps its border and radius without a shadow. `InlineNotice` keeps its light border.
- Below 720 px: 16 px page padding. No panel border, radius, background, or padding. Leave 32 px between adjacent panels.
- Dark mode is not built (D59); every colour goes through the tokens so it can be added later.

---

## 11. Motion

Purpose: communicate state, not decorate.

Timing:
- Hover/focus: 120–160ms.
- Local state change: 160–220ms.
- Drawer/dialog: ≤ 200ms.

Signed-in app motion is **functional only** and ≤ 200 ms: press feedback (`:active` scale .97), drawer/dialog/popover open and close, state change, save confirmation. No motion library in the app. `prefers-reduced-motion: reduce` removes movement and keeps only short opacity/colour changes that confirm state. Hover effects are gated by `@media (hover: hover) and (pointer: fine)`.

Easing:

```css
--ease-out: cubic-bezier(.16, 1, .3, 1);
--ease-standard: cubic-bezier(.2, .8, .2, 1);
```

One authored signature interaction:

**Red Thread Transition** — when the user chooses the next recommended task from “Hôm nay”, a thin red line briefly extends from the selected row toward the destination title before the content settles. It must last < 300ms (currently 280 ms; the one documented exception to the 200 ms app limit) and respect `prefers-reduced-motion`.

No staggered page-load choreography **in the signed-in app** (the signed-out landing page follows §11.1).
No bounce/elastic easing anywhere.

---

## 11.1 Landing page (Persuade): scoped exception to §0, §7 and §11

The signed-out `/` is a **Persuade** surface, not an Operate surface. §0 refusals, §7 and §11 govern the signed-in app; the landing follows this section. Same `--ep-*` tokens, same family Be Vietnam Pro, red keeps its three meanings (where I am, what needs action, what was corrected/verified).

Allowed on the landing only:
- **Entrance** ≤ 600 ms. The LCP element (`h1` below 720 px, the product poster at 720 px and up) never starts from `opacity: 0`.
- **Scroll-driven motion** with `animation-timeline: view()` / `scroll()`, only `transform` and `opacity`, wrapped in `@media (prefers-reduced-motion: no-preference)` and `@supports (animation-timeline: view())`. No fallback is required: unsupported browsers see the full static content.
- **Pinned product frame:** one sticky frame stays while three steps scroll past and its content changes Chat → Duyệt bài → Sổ điểm. Below 720 px and under `reduce`, the steps are stacked and each carries its own image (final state, no pinning).
- **Live clip:** one muted loop of 6–8 s in the first screen. Poster first (it protects LCP); the clip loads after the `load` event; it never plays under `reduce` or `Save-Data`. The full video opens only on user action (`Xem video`), has no audio track and uses `preload="none"`.
- **Count-up numbers** (integers only), line-drawing of the three-step diagram, once per visit.
- **Type:** a larger scale than the app. `h1` ≥ 56 px (≥ 36 px at 375), `h2` ≥ 40 px (≥ 28 px), body 18 px; `clamp()` is allowed here. One idea per screen; vertical rhythm ≥ 96 px (≥ 64 px at 375).
- **Depth:** product frames may carry one static shadow from the popover family (§7, no new colour) and lift ≤ 6 px with `translateY` in ≤ 200 ms on hover, only under `@media (hover: hover) and (pointer: fine)` and `no-preference`.

Budgets: LCP ≤ 2.5 s on mobile 4G; JS of `/` ≤ 256 KB gzip (extra JS limited to one inline script ≤ 0.5 KB and one small client component for opening the video); CLS ≤ 0.1; axe 0 serious/critical; no animation library.

Still forbidden: bounce/elastic, sound, carousels or timed tabs, confetti, tilt, glass, gradient text, coloured glow.

---

## 12. Global interaction rules

- One obvious primary action per screen or working state.
- Secondary actions: max 2 visible near the primary task.
- Everything else moves to overflow/context menus.
- Prefer inline edit to modal.
- Prefer progressive disclosure to showing every setting.
- Smart defaults first; ask only when uncertainty matters.
- Preserve list position when opening/closing detail views.
- Keyboard focus is always visible.
- Clickable rows must have clear hover/focus, but row text remains selectable where useful.

---

## 13. Global language / UX copy

UI is Vietnamese-first and plainspoken.

Translate technical system concepts into user intent:

| Internal concept | Student-facing | Teacher-facing |
|---|---|---|
| Escalation | Cần giảng viên hỗ trợ | Cần xử lý |
| Confidence | Mức độ chắc chắn | Độ tin cậy |
| PII redaction | Đã ẩn thông tin cá nhân | Đã bảo vệ thông tin cá nhân |
| RAG source | Nguồn tham khảo | Nguồn dùng để trả lời |
| Fallback model | — | Model dự phòng |
| Trace | — | Chi tiết yêu cầu |
| AI answer author | Trợ lý AI | Trợ lý AI |
| Pending review | Chờ giảng viên xác nhận | Chờ xác nhận |
| Verify | Đã được giảng viên xác nhận | Xác nhận |
| Reject | Không hiển thị | Loại khỏi tri thức |

Rules:
- Button = verb/action: `Duyệt bài`, `Gửi trả lời`, `Xác nhận công thức`.
- Error states say problem + recovery.
- Avoid “Thành công!” toasts for ordinary saves; use quiet inline confirmation unless the action is high stakes.

---

# 14. Route-by-route UI contract

Each route below describes the primary job, first viewport, essential objects, and what must be hidden until needed.

## 14.1 `/` — Hôm nay

### Student
Primary job: know the next useful learning action.

First viewport:
1. Greeting + date, quiet.
2. **One recommended action** with reason and estimated time.
3. Today timeline: next class/deadline/exam.
4. Recent learning continuation.

Do not show:
- dashboard metric cards,
- weekly charts above the fold,
- more than one primary CTA.

Recommended action examples:
- “Ôn lại Mật mã đối xứng — bạn sai 4/7 câu gần nhất.”
- “Bài tập 03 còn 18 giờ — tiếp tục từ câu 5.”

### Teacher / TA
Primary job: resolve work requiring human judgment.

First viewport:
1. `5 việc cần xử lý hôm nay`.
2. Work grouped by urgency under text labels (`h3`): **Gấp** (`urgency` overdue or high), **Hôm nay**, **Khi rảnh** (similarity findings, unmatched submissions). Empty groups are not shown. Server order is kept inside each group; the client sets no new thresholds.
3. Give the primary (red) button to the first item with a destination, skipping setup rows. If no item qualifies, show no primary button. Other rows with a destination are whole-row links with `›`; setup rows keep their own actions (S09-7/8, P-11-306).
4. Put the work list in one Panel. The right column (≤ 320 px) contains “Sắp tới” and, when it has data, “Lớp cần chú ý”; each is a `PanelSection` without a surrounding Panel. Below 1100 px they follow the list (S09-10, P-11-314).
5. The class code appears only when “Tất cả lớp” is selected.

No hero metrics.

---

## 14.2 `/chat` — Chat riêng

Primary job: ask personal/course questions safely.

Layout:
- Conversation column centered, max 840px.
- Left history collapsible on desktop; hidden on small screens.
- No permanent right sidebar.
- Citations expand inline under AI answer.
- Tool result (attendance/grades/calendar) renders as compact structured block, not a dashboard card.

PII:
- After redaction, show a compact inline line: `Đã ẩn 2 thông tin cá nhân trước khi gửi cho AI` with `Tìm hiểu`.
- Never show placeholders like `[[SV_1]]`.

Confidence:
- Student sees language such as `AI chưa đủ chắc chắn về câu này` and a clear `Nhờ giảng viên hỗ trợ` action.
- Do not show raw 0.76 bar by default.

---

## 14.3 `/threads` — Hỏi đáp công khai

Primary job: browse and ask public academic questions.

Layout:
- Single main feed + narrow optional topic filter rail on wide screens.
- Filters collapse to popover under 1100px.
- Thread rows show the title, preview, topic/week, response state and latest activity. Staff also see the author's role. A chosen answer replaces the AI response state with `Đã có câu trả lời`.
- Verified state is green text/icon, not green card fill.
- Pinned thread uses subtle icon + ordering, not a special giant card.

Create thread flow:
- Inline composer or dedicated simple page.
- PII firewall happens on submit.
- If personal content detected, use a protected dialog with exactly two primary paths:
  - `Chuyển sang chat riêng`
  - `Ẩn thông tin rồi đăng`

---

## 14.4 `/threads/[id]` — Thread detail

Primary job: understand one discussion, its best answer, and who replies to whom.

- Show the question, chosen answer, then discussion. Use one `Panel` with `PanelSection` separators, not a new panel.
- Indent replies exactly one level. Show up to three by default and open only one reply box at a time.
- The chosen answer has the label `Câu trả lời hay nhất`. AI awaiting review shows `Chờ giảng viên xác nhận` to students and `Chờ xác nhận` to staff.
- Keep `Xác nhận` and `Chỉnh sửa` beside the AI draft. Staff overflow: `Loại khỏi tri thức` and the applicable action `Chọn câu hay nhất`, `Xác nhận và chọn` or `Bỏ chọn`.
- Citations expand inline.

---

## 14.5 `/inbox` — Hộp thư hỗ trợ

Primary job: process escalation tickets quickly.

Use split view on desktop:
- left 380px ticket list,
- right flexible conversation detail.

List filters: Open / Claimed / Answered / All.
Do not display every ticket property in the row.
Row essentials: student alias/name allowed for teacher, short question, age, state, urgency reason.

Detail:
- original question and AI context,
- relevant citations/tool data,
- reply composer,
- optional `Lưu thành tri thức` checkbox/action after answer.

---

## 14.6 `/students` — Sinh viên

Primary job: find a student and notice who needs attention.

First viewport:
- Search.
- Compact filter chips: `Cần chú ý`, `Vắng nhiều`, `Điểm giảm`, `Ít hoạt động`.
- Table: Student / Attendance / Current grade / Participation / Learning activity / Risk.

No row-level action buttons by default. Click row to open profile.

---

## 14.7 `/students/[id]` — Hồ sơ 360

Primary job: understand one student before making a teaching decision.

Header:
- name, student ID, class context,
- risk sentence in plain language if relevant,
- `Thêm ghi chú` secondary action.

Tabs:
- Tổng quan
- Chuyên cần
- Điểm
- Hoạt động học
- Ghi chú

Overview uses a narrative summary first, metrics second.
Charts only when trend/comparison needs visual form.
Do not put six KPI cards at top.

Observation is private and clearly marked `Chỉ giảng viên/TA thấy`.

---

## 14.8 `/attendance` — Điểm danh

Primary job: mark 30 students in < 60 seconds.

This is a dense keyboard-first working surface.

Top:
- session/date selector,
- save state,
- `Lưu điểm danh` primary action (on mobile a sticky bottom bar: `Lưu điểm danh · N có mặt · M vắng`).

Table:
- Student
- Có mặt (default, ink dot)
- Muộn
- Vắng phép
- Vắng
- Participation quick add (shown on row hover/focus or key `P`; always visible as a `+` icon on mobile)

Colour: the default "Có mặt" dot is ink, never red. Red marks only Muộn, Vắng phép and Vắng; each also has a text label.

Use radio-like keyboard cells with visible focus.
Sticky student/name column and header on desktop.
No cards.

If grade scheme missing/unconfirmed, show one slim notice above table; do not block attendance.

Frame (§23, sprint 10.7): page kind `work`. Below 720 px the sticky bottom bar IS the primary action (`data-ep-header-dock`, P-107-14); the header then draws no primary.

### Self check-in on this route (sprint 10.8, `FEAT-attendance-selfcheck`)

Applies only when the course has `self_checkin = true`. Otherwise the route is unchanged.

Header actions (§23.2):
- Primary stays `Lưu điểm danh` (docked below 720 px).
- Secondary `Mở điểm danh`: shown only while the selected session has NO window yet; hidden (not disabled) as soon as round 1 exists (later rounds live in the overflow `⋯`; one job, one button, §23). It opens the window (`Idempotency-Key`) and then navigates to `/attendance/display?course=&session=` in the same tab. Below 720 px it sits in the "Thêm" menu like every secondary.
- Overflow `⋯`, once round 1 exists: `Mở vòng {r+1}` (only while no window is open and r < 3; same flow as `Mở điểm danh`: open, then the projector), `Nhập số đầu người`, `Gọi ngẫu nhiên 5 người`.

Window line: one quiet line inside the panel, directly under the toolbar (the §23.3 job-result slot). Never a second panel, never a toast.

| Window state | Line | Small buttons in the line |
|---|---|---|
| Open | `Đang mở` · `Vòng 2` (round ≥ 2 only) · `{k}/{n}` · `còn mm:ss` | `Mở màn chiếu`, `Đóng` |
| Close queued offline | `Chưa đóng` (warning style) | none; retries by itself |
| Closed | `Đã ghi {a} có mặt · {b} muộn · {u} chưa điểm danh` | `Đánh vắng {u} SV chưa điểm danh` (u > 0 only) |
| Headcount set | appends `· {h} người trong lớp`; if `over_headcount`, warning text `Số điểm danh nhiều hơn số người đếm` | – |

- `{k}` = students checked in for the session, `{n}` = ACTIVE students. While a window is open, the line and the rows refetch every `rotate_seconds` (`refetchInterval`); refetch stops when the window closes or the tab is hidden.
- `Đóng` has no confirmation: its result stays editable on the grid.
- `Đánh vắng…` opens `ConfirmIrreversible` (one bulk write, no bulk undo): title `Đánh vắng {u} sinh viên?`, consequence `{u} sinh viên chưa điểm danh thành Vắng.`, confirm `Đánh vắng`.
- `Nhập số đầu người` turns the line's tail into one number `Field` `Số đầu người` (0–2000), autosaved.
- `Gọi ngẫu nhiên 5 người` opens a `Drawer` `Gọi ngẫu nhiên`: 5 `ActionList` rows (name, MSSV, `Có cờ` / `Ngẫu nhiên`). Nothing else.

Grid rows when the session has at least one window:
- A student without a row starts with an EMPTY status cell (no default `Có mặt`) and the metadata `Chưa điểm danh`.
- Under the name: metadata `Điểm danh lúc 07:03` (earliest check-in of the session).
- `StatusText` chips, at most 2 then `+n`: flag labels (SRS 4.4) in the warning style (§4: amber text + yellow dot); `Chưa xác minh` for assurance 1; neutral `Nhập mã` for `channel = CODE`. Flags never use red.
- Row with uncleared flags: small button `Đã xem` (clears that student's flags for the session; audited; no undo because there is no un-clear API).
- Toolbar `FilterChips`, kept in the URL as `filter=review`: `Tất cả`, `Cần xem ({k})`. Today's `CHECKIN_REVIEW` links here with `filter=review`.
- `Lưu điểm danh` rejected with `422 CHECKIN_UNRESOLVED`: `InlineNotice tone="warning"` first in the panel, `Còn {n} sinh viên chưa điểm danh`, action `Đánh vắng {n} SV chưa điểm danh` (same dialog). While this notice shows, the closed window line drops its own `Đánh vắng…` button (one place only). Edited cells stay.
- 375 px: the grid stays a row list; the window line wraps to two lines (text, then the two buttons at 44 px).

Course setting (TEACHER, on `/class/settings`): one `Section` `Điểm danh bằng mã`.
- `Switch` `Điểm danh bằng mã`. When on: `Chu kỳ mã` (giây, 5–60), `Tính muộn sau` (phút, 0–120), `Yêu cầu` as `SegmentedControl` `Web hoặc app` / `Chỉ app`.
- Progressive: `Vị trí` (`Switch`, `Dùng vị trí hiện tại`, `Bán kính (m)`) and `Mạng trường` (`Textarea`, placeholder `10.0.0.0/8`).
- With `Vị trí` on, the line `Lớp này kiểm tra vị trí khi điểm danh.` sits next to the switch. It is the legal notice (Luật 91/2025 Đ31 k3), the only sentence allowed here.
- `422` errors appear at the field.

---

## 14.8.1 `/attendance/display` — Màn chiếu điểm danh

Primary job: every student in a 200-seat hall can scan the QR or read the short code within 30 s.

Role: TA, TEACHER. STUDENT / ADMIN get the standard blocked screen and the page makes zero `/api/v1` calls.

Frame: OUTSIDE the app shell: no sidebar, top bar, bottom nav, `Page` or `PageHeader`. Route group `app/(present)/` with the same `AuthGate`. It is the one presentation route allowed by §23.1 (P-108-8). There is a visually hidden `h1` `Màn chiếu điểm danh`. The open window is found from `GET …/sessions/{sid}/checkin-windows`.

Layout. Target landscape ≥ 1280×720. Portrait stacks the same blocks in the same order.

```
┌───────────────────────────────┬──────────────────────────────┐
│                               │ Mã điểm danh                 │  meta
│            QR                 │ ABC 123                      │  code
│          (square)             │ 87 / 120                     │  count
│                               │ còn 07:42 · Vòng 2           │  meta
│                               │    [Đóng điểm danh] [Thoát]  │
└───────────────────────────────┴──────────────────────────────┘
```

- QR: `uqr` SVG, ECC `L`, quiet zone 4 modules, `--ep-ink` modules on `--ep-surface`.
  - Side = `min(100dvh − 2 × --ep-space-8, 56vw)`.
  - Measured with `uqr` 0.1.3: the 162-character URL on a Cloudflare quick-tunnel host is version 8 (49 modules) at `L` and version 9 at `M`. `L` keeps each module ≈ 10 % larger, and nothing on a projector damages the code.
- Short code: 6 Crockford characters shown as `ABC 123`, tabular figures, letter-spacing `.08em`. Label above: `Mã điểm danh`, the same words as the field on `/checkin`.
- Count: `{checked_in}`, plus `/ {headcount}` only when a headcount is set. No ring, no bar (no gamification).
- Countdown to `closes_at`. The round appears only when it is ≥ 2.
- Actions, bottom right at UI-label size: `Đóng điểm danh` (secondary) and `Thoát` (ghost). `Esc` = `Thoát` (back to `/attendance?course=&session=`). There is no red primary: nobody in the room is invited to press anything.
- Colour: no red on this screen. `Mất kết nối` uses the warning style.
- Motion: QR and code swap instantly, with no transition.

Type: three scoped tokens, used ONLY by this route's CSS module. This is a scoped exception like §11.1; `ui-antipatterns.sh` check 32 fails on these tokens anywhere outside `features/attendance/display/` (and `shared/styles/`, where they are defined).

| Token | Value | ≈ px at 1280×720 | Use |
|---|---|---:|---|
| `--ep-text-projector-code` | `14vmin` | 101 | short code |
| `--ep-text-projector-count` | `8vmin` | 58 | count, `Đã đóng` |
| `--ep-text-projector-meta` | `4vmin` | 29 | label, countdown, round, `Mất kết nối` |

On a 3 m wide image of 1280 px, the code's cap height is ≈ 17 cm. `[SUY LUẬN]` By the usual sign rule of 1 cm of letter height per 1–2 m, that reads from 17–34 m. The QR module is ≈ 25 mm. `[SUY LUẬN]` A 12 MP phone camera resolves 4 px per module up to ≈ 15–20 m; beyond that, students type the short code.

Behaviour:
- Poll `GET …/display` once per step. Schedule the next request at `step_expires_at` converted with `offset = server_time − Date.now()` (measured on every response), plus 150 ms. If the same step comes back, retry once after 500 ms. That is 6 requests a minute at 10 s rotation (limit 30).
- The countdown and the step timer use the same offset. The laptop clock is never trusted.
- `navigator.wakeLock.request("screen")` while the window is open (native API; failure ignored).
- Offline / 5xx: keep the last QR and code while the server still accepts them (until `step_expires_at + rotate_seconds`, server time). After that, show a same-size empty square with `Mất kết nối` (P-108-7). Retry after 1, 2, 4 s, capped at `rotate_seconds`.
- `409 WINDOW_CLOSED`, or the countdown reaches 0: the QR area becomes `Đã đóng` (count size) with the final count; the only action left is `Thoát`.
- Loading: a `Skeleton` square at QR size. First-load error: `InlineNotice tone="danger"` `Không tải được mã` + `Thử lại`.

---

## 14.8.2 `/checkin` — Điểm danh (sinh viên)

Primary job: a student is marked present in one action, within 3 s of scanning, on a 375 px phone.

Role: STUDENT. TA / TEACHER / ADMIN get the standard blocked screen with no API call.

Frame (§23): inside the app shell, kind `read`, `h1` `Điểm danh`, no header meta (the course is in the top bar), one `Panel`.
- The route is a student item in `nav.ts` (`Điểm danh`, one of the 10 student items: sidebar, «Thêm» on mobile, «Tìm nhanh»), so `frame.spec.ts` covers it through the nav list like any other route (P-11-137).
- Route group `app/(checkin)/checkin/`. Its layout runs BEFORE `AuthGate`:
  1. Store `{c, token, at}` in `sessionStorage` (`ep.checkin`, ≤ 60 s).
  2. Clear the hash with `history.replaceState`.
- Reason: `AuthGate` sends a signed-out user to `/login?next=` with path and query only, so the fragment would be lost.
- The page then reads the token only from `sessionStorage` and deletes it on use.

States (one panel, content centred in the read column):

| State | Panel content | Primary (docked bar below 720 px) |
|---|---|---|
| Sending (token) | `Skeleton` of the result size | none |
| Done | `Đã điểm danh 07:03` in the Data emphasis role and one `Check` icon in `--ep-red` (meaning "đã xác nhận"); nothing else | none |
| No token, app with `BarcodeDetector` (`qr_code`) | link button `Nhập mã` | `Quét mã điểm danh` |
| Scanning | square camera view as wide as the panel; small button `Thoát` | none |
| No token, web, or no detector | `Field` `Mã điểm danh` (`autocapitalize="characters"`, `autocomplete="off"`, `autocorrect="off"`, `spellcheck={false}`, `enterkeyhint="go"`, placeholder `ABC 123`) + metadata `Lớp {mã lớp}` | `Điểm danh` |
| Camera denied | as above + warning text `Chưa cấp quyền camera.` | `Điểm danh` |
| Error | one sentence from US-AS-09 AC4 / AC10: a field error on the code path, an `InlineNotice` on the token path | offline: `Thử lại`; expired / invalid in the app: `Quét mã điểm danh`; on the web: none (scan again with the camera) |
| 429 | `Thử lại sau {n} giây.`, counting down | disabled, with that reason |
| Location check on (`attendance.geo_check`, P-108-3) | the line `Lớp này kiểm tra vị trí khi điểm danh.` is painted first; geolocation is requested on the next frame | – |

- Only facts. No sentence explaining how check-in works, no install prompt, no tips.
- The success check is the only red on the screen. Errors use the standard danger notice.
- Scanner:
  - "With `BarcodeDetector`" means more than the API and `qr_code` being listed: one trial `detect()` on a sample QR drawn in place must return a result; an error, zero results, or no answer within 3 s counts as no detector, and the screen shows only the `Mã điểm danh` field (P-11-131).
  - `getUserMedia({video: {facingMode: "environment"}})` + `BarcodeDetector({formats: ["qr_code"]})`, about 5 frames per second.
  - Accept only: `origin` = the app's origin, path `/checkin`, `c` a UUID, a non-empty hash. Other codes are ignored silently.
  - `track.stop()` on accept, `Thoát`, leaving the route, and `visibilitychange` to hidden.
- App or web: `window.Capacitor?.isNativePlatform?.()`. `frontend/` imports no `@capacitor/*` package (ARCHITECTURE §11.7).
- 375 px: one viewport. With the keyboard open, the code field scrolls into view above the docked bar.

---

## 14.9 `/me` — Kết quả của tôi

Primary job: understand personal standing and what affects it.

First viewport:
1. Current course grade sentence / status.
2. `Giải trình điểm` breakdown as a linear calculation.
3. Attendance + participation summary. A session with a check-in shows the metadata `Điểm danh lúc hh:mm` (`checked_in_at`); nothing else about check-in reaches this page.
4. Upcoming graded work.
5. Weekly learning time as a small trend lower on page.

What-if action:
- Inline question/control: `Nếu cuối kỳ được [ 8.0 ], điểm học phần sẽ là…`
- Also support natural-language chat handoff.

Do not gamify with streaks or ranks.

---

## 14.10 `/gradebook` — Sổ điểm

Primary job: inspect and prepare final grades safely.

Header actions:
- `Xem công thức` secondary.
- `Chốt điểm` primary only when allowed.

If scheme not confirmed:
- persistent slim warning at top,
- `Chốt điểm` disabled with reason visible on focus/hover.

Table:
- Student, components, bonuses/penalties, current total, final exam, final grade, status.
- Scores are displayed exactly as the server returns them, never rounded; each column pads zeros to its longest fraction, comma decimal, right-aligned, `tabular-nums`.
- One vertical scroll area as tall as the remaining viewport, virtualised; header and student column are sticky inside it.
- Status column shows each row's status (Đã chốt vN / Thiếu điểm / Chưa tính được / Liệt / Khác bản chốt; **Thiếu điểm** in amber), blank when the row has none, and is hidden when no row has a status to show.
- Freeze name and key total columns where useful.
- Editing is inline.
- Audit/history entry appears from row context, not always-visible button.

---

## 14.11 `/gradebook/scheme` — Công thức điểm

Primary job: turn extracted policy into an explicit confirmed rule.

Layout is a **review document**, not a form wall.

- Left/main: extracted structured formula, each rule in readable sections.
- Right/context panel: source citation/page preview on wide screens; drawer on smaller screens.
- Ambiguities appear inline exactly where the missing rule belongs.
- `Xác nhận công thức` fixed/sticky only after all blockers resolved.
- New policy version shows a focused diff view.

---

## 14.12 `/grading` — Hàng chờ chấm bài

Primary job: find submissions needing human review.

Rows:
- Student
- Assignment
- Source
- AI score / deterministic score
- review state
- flag reason
- submitted time

Filters default to `Cần xem kỹ` and `Chưa duyệt` when outstanding work exists.
Bulk publish only appears after valid selection.

---

## 14.13 `/grading/[submissionId]` — Duyệt bài

Primary job: compare student work with rubric evidence and make a final grading decision.

Desktop layout:
- 52–58% left: submission document.
- 42–48% right: rubric criteria + AI evidence + score controls.

Right panel structure:
1. Overall status + total score.
2. Each criterion in a flat section separated by rules.
3. Student excerpt evidence quoted under criterion.
4. Editable score.
5. AI comment, editable.

Flag discrepancy >1 point as an inline amber notice.
Evidence highlight in the submission: the background is held about 1 s, then fades out in 200 ms (the hold is a state, not motion; under `reduce` it is held then removed instantly).
Primary action at bottom, always fully visible in a sticky bar with progress (`Đã duyệt 12/85`) and key hint `A`: `Duyệt bài`.
Publish remains a separate deliberate action.

---

## 14.14 `/documents` — Tài liệu giảng viên

Primary job: manage source material and AI visibility.

Table/list:
- name,
- type,
- week/topic,
- use for AI,
- visible to students,
- processing status,
- updated date.

The upload button opens the file picker. Dragging files into the document area shows a drop overlay; text, links and drags outside the area do not trigger it. General upload and drop default to Bài giảng. The separate `Tải quy chế môn học` action selects Quy chế môn học for that pick only. Change type and visibility through the row menu, with the existing permissions for each action (S10-15…18, P-11-310).

Keep both `ANSWER_KEY` labels on one line: `Không hiển thị cho sinh viên` · `Không dùng cho AI của sinh viên`. Do not disable the whole menu.

---

## 14.15 `/library` — Thư viện

Primary job: find a learning resource and use it.

Student view:
- Search first.
- Filters: week/topic/type.
- Prefer a clean list with file-type mark and useful metadata.
- PDF preview is detail view.
- One link across each row opens the document; its trailing `›` aligns with rows that do or do not have a menu. The menu has `Hỏi Trợ lý AI` only when permitted. Keep the exam-paper action `Luyện đề này` where available.

Avoid marketplace-style cards.

---

## 14.16 `/calendar` — Lịch

Primary job: see what happens next.

Default to week/list based on viewport and user history.
- Month view available, not necessarily default.
- Events use restrained semantic accents; not rainbow category blocks.
- Upcoming list on mobile.
- `Thêm vào lịch` / ICS is secondary utility.

---

## 14.17 `/questions` — Ngân hàng câu hỏi

Primary job: review and curate exam/practice questions.

Use table/list + review drawer.
Filters:
- state,
- topic,
- difficulty,
- type,
- source.

Question content opens in a wide drawer or detail page.
Review actions: `Duyệt`, `Chỉnh sửa`, overflow `Loại`.

Do not show AI generation controls by default; place under `Tạo câu hỏi` flow.

---

## 14.18 `/practice` — Luyện đề

Primary job: choose a useful practice mode.

First viewport:
- one recommended practice block based on recent mistakes,
- `Theo chủ đề` and `Thi thử` as two clear mode choices below,
- recent attempt continuation.

No game dashboard.
No streak/leaderboard.

---

## 14.19 `/practice/[attemptId]` — Làm bài

Primary job: answer without distraction.

- Minimal header: progress, time only in mock exam, exit.
- One question at a time by default for small screens; desktop can show question navigator.
- Immediate feedback only in topic practice mode.
- Explanation appears after answer, with citation.
- Essay answer uses calm writing area with character/word helper only if necessary.

---

## 14.20 `/practice/history` — Lịch sử luyện tập

Primary job: identify what to practice next.

Use chronological rows + topic weakness summary.
No achievement badges.

---

## 14.21 `/insights` — Lỗ hổng kiến thức

Primary job: decide what teaching material should change.

First viewport:
- report date + `Tạo báo cáo mới` when new data exists,
- ranked topics as an editorial list, not score cards.

Each topic:
- clear title,
- why it ranked high,
- key signals,
- 3–5 anonymized example questions in collapsible section,
- suggested teaching action.

Actions: `Tạo thread ghim`, `Tạo buổi ôn tập`.
Comparison with previous snapshot appears later.

---

## 14.22 `/observability` — Quan sát AI

Primary job: diagnose system behavior.

This surface can be denser than teacher/student pages.

Top is a compact status strip, not metric cards:
- Request volume
- p95 latency
- error rate
- fallback rate
- daily cost

Below:
- time series only when trend matters,
- request table,
- detail drawer with masked prompt, tools, confidence, trace link.

PII events have explicit privacy-safe presentation.

---

## 14.23 `/settings/llm` — Cấu hình LLM

Primary job: assign provider/model safely by task.

Structure:
1. Provider connections.
2. Task routing table.
3. Fallback chain.
4. Embedding config, visually separated because changing it requires re-index.

API keys are write-only; after save show only masked/connected state.
`Test kết nối` is local secondary action on provider row.

Avoid exposing advanced fields until `Cài đặt nâng cao` expands.

---

## 14.24 `/settings/integrations` — Tích hợp

Primary job: connect and test Mail / IMAP / Teams.

Use one flat section per integration separated by large spacing and rules.
Do not create three giant cards.

Show:
- state,
- required fields,
- test action,
- last successful check.

Teams explains admin-consent dependency in plain language.

---

## 14.25 `/analytics` — Số liệu lớp học

Primary job: understand class-level patterns, not monitor students obsessively.

Sections:
- Learning activity
- Escalation / support
- PII protection
- Grade/review quality
- Cost only for authorized roles

Use charts only for comparisons/trends. If the answer is a number, show a number with context instead of a chart.

---

# 15. State design

Every interactive component and route must support:
- default,
- hover,
- focus,
- active/selected,
- disabled,
- loading,
- empty,
- error.

### Empty states

State the fact in a short title. Add at most one button if an existing control does not do the same job. Add one approved sentence only when the user would not know what to do next (§23.4).

Bad:
> Không có dữ liệu.

Good:
> Chưa có câu hỏi cần xử lý

### Loading

- Skeleton mirrors final content.
- Keep shell/navigation stable.
- Never block whole screen because one panel is loading.

### Errors

One line saying what failed + one button (§23.5):
> Không tải được bài nộp · **Thử lại**

A second sentence about the user's data ("Chữ bạn đã nhập vẫn còn") only when the screen holds unsaved input.

---

# 16. Accessibility

Minimum:
- WCAG AA text contrast.
- Visible focus ring: 2 px ink with a 2 px white offset.
- 44x44px effective touch target for touch UI.
- Do not encode status by color alone.
- `aria-live` for chat streaming status and notification arrival.
- Tables use proper headers, captions where useful, and keyboard-safe editing.
- Dialog focus trap + restore focus.
- Respect `prefers-reduced-motion`.
- Browser zoom to 200% must remain operable.
- Vietnamese diacritics must never clip due to line-height.

---

# 17. Responsive behavior

### Breakpoints

Suggested structural breakpoints, not typography breakpoints:
- `< 720px`: mobile.
- `720–1099px`: compact/tablet.
- `>= 1100px`: desktop.
- `>= 1440px`: wide task surfaces may use context panels.

### Rules

- Collapse navigation before shrinking content typography.
- Split views become list → detail navigation on mobile.
- Side panels become full-screen sheets/pages.
- Dense gradebook/attendance may use deliberate horizontal scrolling with frozen first column.
- Chat composer remains reachable above mobile keyboard.

---

# 18. Design tokens contract

Coding Agent must create semantic tokens, not scatter literal values.

Minimum token categories:

```text
color.background.*  (canvas, surface, surface-subtle, surface-strong)
color.text.*
color.action.*
color.state.*
color.rule.*
color.action.primary
color.control.border
space.*
radius.*
type.*
motion.*
size.sidebar.*
size.header.*
z.*
```

Page CSS/components may not introduce a one-off color, radius, or arbitrary shadow without a documented reason.

---

# 19. Component architecture recommendation

```text
AppShell
├── Sidebar
├── TopBar
├── NotificationPopover
├── CommandPalette
└── RouteOutlet

Page primitives
├── PageHeader
├── Section
├── ui/Panel.tsx (Panel, PanelSection)
├── ActionList
├── Toolbar
├── DataTable
├── Tabs
├── SegmentedControl
├── InlineNotice
├── StatusText
├── EmptyState
├── Skeleton
├── Drawer
├── Dialog
└── Composer

Domain components
├── PIIProtectionNotice
├── CitationList
├── VerificationState
├── EscalationRow
├── StudentRiskSummary
├── AttendanceGrid
├── GradeCalculation
├── GradeSchemeReview
├── SubmissionReview
├── QuestionReview
├── KnowledgeGapTopic
├── LLMRouteTable
└── RequestTraceDetail
```

Rule: domain components compose primitives; they do not reinvent buttons, spacing, dialogs, or typography.

---

# 20. Implementation order for Coding Agent

1. Build tokens and base typography.
2. Build AppShell + responsive navigation.
3. Build primitives and all states.
4. Build role-specific “Hôm nay” screens.
5. Build highest-frequency work surfaces:
   - Chat
   - Inbox
   - Attendance
   - Gradebook
   - Grading detail
6. Build remaining routes.
7. Add responsive transformations.
8. Add keyboard/accessibility states.
9. Add motion last.
10. Perform one complete visual consistency pass and one responsive/a11y pass.

Do not polish each route into a separate design language. The system wins through consistency.

---

# 21. Agent anti-pattern detector checklist

Reject or refactor when any of these appears without a task-specific reason:

- 3+ same-size KPI cards at page top.
- A card containing multiple smaller cards.
- More than one Panel per working region, a Panel around decoration or a single KPI, a Panel inside a Panel, or 3+ same-size Panels in a row at page top.
- More than one primary filled-red button in the same working region.
- Icon-only desktop primary navigation.
- A modal for a simple edit form.
- Decorative red, including navigation indicators and progress bars.
- More than two visible secondary actions beside primary action.
- Random font sizes outside the role scale.
- Generic `gray-*` colors instead of semantic tinted neutrals.
- Giant empty hero/title region in an app screen.
- Loading spinner replacing the entire route.
- Technical AI terms shown to students when plain language is possible.
- Progress rings, gamified streaks, confetti, or leaderboard patterns in normal learning flows.
- A route that sets its own frame width, padding or viewport height.
- A sentence under a page or section title.
- An empty state with body text, an icon, or a button that repeats a header action or a tab.
- Header meta that repeats the selected course.
- Yellow used as text, or more than three yellow marks in one viewport.

---

# 22. Definition of done

A route is not done because it “looks clean.” It is done when:

1. A role-appropriate user can identify the primary task within ~3 seconds.
2. The first viewport has one obvious action path.
3. Secondary complexity is available but not competing.
4. All component states exist.
5. Keyboard/focus behavior is complete.
6. Narrow and wide layouts are structurally sound.
7. Long Vietnamese text does not break layout.
8. The screen uses the same tokens/primitives as the rest of EduPilot.
9. There is no container beyond the one Panel per working region, and no unnecessary badge.
10. Red has a semantic reason everywhere it appears.
11. The route passes the page frame contract (§23) with zero deviations in `frame.spec.ts`.

---

# 23. Page frame contract

Every signed-in route is built from the same frame. A route chooses a **kind** and fills slots; it never sets width, padding, height, alignment or title typography of the frame. The primitives in `frontend/src/shared/ui/` own all of that, and `frame.spec.ts` measures it on every route.

## 23.1 Page: exactly two kinds

| Kind | Use when | Content width | At 1440 (sidebar 216) |
|---|---|---|---|
| `work` | The body holds a table, a list with row actions, a grid, or two panes | fills the main area, capped at `--ep-page-work` (100 rem) | x 240 → 1416, width 1176 |
| `read` | The body is one column: a report, a form, a settings page, a document, a single task | `--ep-page-read` (50 rem) | x 428 → 1228, width 800 |

- The page is always centered in the main area (`margin-inline: auto`). Side padding is `--ep-space-6` (`--ep-space-4` below 720 px). Top padding `--ep-space-10`, bottom `--ep-space-20`.
- Below 1100 px both kinds are the same: full width minus side padding.
- Decision rule, in order: (1) a `DataTable`, a grid (calendar, attendance, gradebook) or a `Split` → `work`; (2) otherwise → `read`. A route never mixes kinds between its states (data, empty, loading, error). `/` is a different screen per role, so its kind is set per role.
- `--ep-page-work` and `--ep-page-read` are read only by `shared/ui/Layout.module.css`. `Page` accepts no `className` and no width prop.
- Presentation route outside the frame (P-108-8): only `/attendance/display` (§14.8.1).
  - It renders outside `AppShell`, with no `Page` or `PageHeader`, and is not measured by `frame.spec.ts`.
  - It may size by the viewport (`vw`, `dvh`) and use the `--ep-text-projector-*` tokens. For that reason `ui-antipatterns.sh` checks 24–25 skip `features/attendance/display/`, and check 32 keeps the tokens inside it.
  - No other route may use this exception. A new one needs a proposal.

## 23.2 PageHeader: one pattern

```
[← back link]                                   optional, its own row
Title (h1)                    [secondary ≤ 2] [primary]     row 1, min-height 36 px
meta · meta · meta                                          row 2, optional, one line
```

- Title: `h1.ep-page-title`, one per route, rendered only by `PageHeader`.
- No description sentence. The `description` prop does not exist.
- Meta: at most one line of data (counts, dates, a status). It truncates with an ellipsis, never wraps at ≥ 720 px. It never repeats the course code or name shown in the top bar, and never contains a sentence.
- Actions sit on the title row, right-aligned to the page edge: at most one primary (rightmost) and two secondary. Anything else goes into the overflow menu. Actions are passed as data (`primary`, `secondary`, `more`), not as free JSX.
- A route with one working region puts its primary action in the header, never in the region's toolbar and never again in the empty state.
- Row 1 has the same height with or without actions, so the body starts at the same y on every route (two values only: without meta, with meta).
- Below 720 px: title, then meta, then one action row (primary first, full width; secondary actions collapse into one "Thêm" menu button).
- Below 720 px a route may dock its primary action in a fixed bar above the bottom navigation (`data-ep-header-dock`; §14.8 attendance, §14 submission review). The dock replaces the header's primary: the header then renders no primary. One action is one visible button at every width.
- Header → body gap `--ep-space-10` (`--ep-space-8` below 720 px).

## 23.3 Body: sections and panels

- One working region = one `Panel`, as wide as the page column and as tall as its content. It has no `padding` or `className` prop.
- From 720 px, separate the white surfaces with a 1 px `--ep-panel-border` and use `--ep-space-6` padding. Below 720 px, the panel has no frame or padding. Neither has a shadow.
- A page with one region has no `h2`: the `h1` names it. A page with two or more regions gives each a `Section` whose `h2.ep-section-title` sits outside the panel. `h2` is rendered only by `Section`.
- A section title has no second line. `Section` has `title` and at most one `action`; the `description` prop does not exist. Data that used to live there moves into the panel or into the header meta.
- Section → section gap `--ep-space-12`; title → panel gap `--ep-space-4`.
- Page-level `Tabs` or `Toolbar` (they control the whole body) sit between header and body. A toolbar that controls one table sits inside that table's panel, first. `Toolbar.end` holds table controls only (a switch, a sort); page actions belong to the header (§23.2).
- Filter state of page-level `Tabs` and `Toolbar` lives in the URL query, not in `sessionStorage`: leaving the route, reloading and sharing the link all keep it.
- The result line of a background job ("Đã chấm xong 12 bài") is a quiet confirmation line directly under the region's toolbar, inside the panel. It reads the job state, so a reload shows it again; it never shifts the layout.
- Side-by-side regions exist only through `Split`:
  - `ratio="main-aside"`: main `1fr`, aside 340 px, gap `--ep-space-6`; stacks below 1100 px.
  - `ratio="list-detail"` with `fill`: one panel, list 380 px + detail, as tall as the viewport (`100dvh − top bar − header`), panes scroll on their own; below 1100 px it becomes list → detail navigation. `fill` applies only while the list has rows. An empty or failed list renders a normal content-height panel.
  - `ratio="review"` (`/grading/[submissionId]`): left 55 % (submission) / right 45 % (rubric + score); allowed range 52–58 / 42–48 per §14.13; two columns from 1024 px; below 1024 px it stacks (submission on top, rubric + score below), like `main-aside`.
  - Viewport-relative heights are allowed nowhere else.

## 23.4 EmptyState: one pattern

- A short title (≤ 40 characters, no full stop), at most one button, and one approved sentence if needed. Align left with `--ep-space-6` vertical padding. No icon or illustration.
- The button exists only when no control already visible on the screen does the same thing. It is never the header's primary action, never a duplicate of a tab or filter, and is always `variant="secondary"`.
- The title states the fact ("Chưa có câu hỏi", "Không có câu hỏi khớp bộ lọc"). It does not explain the feature.
- A reason the user needs in order not to make a mistake (why an action is locked) goes into the tooltip of that control, per the UI text rule.
- The container keeps its frame: same panel, same width, content height. A panel is never stretched to fill the screen around an empty state.
- `EmptyState` takes `title`, optional `hint` (SRS 2.4), and optional `action`. No `children` or `icon`.

## 23.5 Loading and error

- Loading: the header renders immediately; the body shows a `Skeleton` inside the same panel frame the data state will use. The `h1` and the panel edges do not move between loading and data (CLS ≤ 0.1).
- Error: one `InlineNotice tone="danger"` as wide as the page column, in place of the region: one line saying what failed, and `Thử lại`. A second sentence is allowed only when the screen holds unsaved input ("Chữ bạn đã nhập vẫn còn").
- Loading, empty and error never change the page kind, the header, or the tabs.

## 23.6 Density

Fixed values; a route does not override them.

| Thing | Value |
|---|---|
| Control height (button, input, select) | 36 px; 44 px below 720 px or on coarse pointers |
| Small button | 32 px; 44 px below 720 px or on coarse pointers |
| Table row | 48 px; `dense` 44 px |
| List row (`ActionList`) | min 56 px |
| Text sizes in `main` | the seven roles of §5, nothing else |
| Gap between sibling controls | `--ep-space-2` |

## 23.7 Enforcement

1. Types: the removed props make every old call site a compile error.
2. `scripts/ui-antipatterns.sh` checks 24–32 (frame width, viewport height, reaching into primitives, meta repeating the course, hand-made titles, empty-state duplicates, long titles, yellow as text, projector tokens outside the projector route). Checks 24–25 skip `features/attendance/display/` (§23.1).
3. `frontend/e2e/frame.spec.ts` measures the rules above in the DOM on every route × role × 1440 / 375 × data / empty / loading / error. A route is done when it has zero deviations.
