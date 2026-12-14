"use client";

import { Plus, SlidersHorizontal, X } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiClient, cursorPagination, useCursorList } from "@/shared/data";
import { ApiErrorNotice } from "@/shared/data/ApiErrorNotice";
import { useClassCourse } from "@/features/members/classApi";
import { useSession } from "@/shared/session/session";
import { Button, type Column, DataTable, Drawer, EmptyState, Field, Input, MenuList, Page, PageHeader, PageState, Panel, Popover, Select, Skeleton, StatusText, Toolbar } from "@/shared/ui";
import { useMinWidth } from "@/shared/lib/useMinWidth";
import { useUndoLine } from "@/shared/lib/useUndoLine";
import { QuestionForm } from "./QuestionForm";
import { QuestionReview } from "./QuestionReview";
import { BulkBar } from "./BulkBar";
import { ExtractPanel, GeneratePanel } from "./CreateFlows";
import { SuggestPanel } from "./SuggestPanel";
import { DIFF_LABEL, ORIGIN_LABEL, qKey, qPath, REVIEW_LABEL, REVIEW_TONE, TYPE_LABEL, type QuestionRow } from "./questionsApi";
import s from "./Questions.module.css";

/** Ngân hàng câu hỏi thật (US-PE-03): bảng có bộ lọc, nút chính `Tạo câu hỏi`, hàng mở Drawer `QuestionReview`. Chỉ Giảng viên / TA; sinh viên không có đường vào. */
export function QuestionBank() {
  const cc = useClassCourse();
  if (cc.state === "loading") return <Page kind="work"><PageHeader title="Ngân hàng câu hỏi" /><Panel><Skeleton lines={8} /></Panel></Page>;
  if (cc.state === "none")
    return (
      <Page kind="work">
        <PageHeader title="Ngân hàng câu hỏi" />
        <Panel><EmptyState title="Chưa chọn lớp" /></Panel>
      </Page>
    );
  return <Bank key={cc.course.id} courseId={cc.course.id} code={cc.course.class_code} isTeacher={cc.canManage} />;
}

type Creating = null | "MCQ" | "CODE" | "AI" | "EXTRACT" | "GENERATE";

/** Menu Tạo câu hỏi (US-P9-04 AC2): «Soạn tay» là nhóm cha mở ra Câu trắc nghiệm / Bài lập trình; mục chỉ có nhãn. */
function CreateMenu({ close, pick }: { close: () => void; pick: (c: Creating) => void }) {
  const [hand, setHand] = useState(false);
  const go = (c: Creating) => () => {
    pick(c);
    close();
  };
  if (hand) {
    return (
      <MenuList
        key="hand"
        autoFocus
        items={[
          { label: "Câu trắc nghiệm", onSelect: go("MCQ") },
          { label: "Bài lập trình", onSelect: go("CODE") },
        ]}
      />
    );
  }
  return (
    <MenuList
      key="root"
      autoFocus
      items={[
        { label: "Soạn tay", onSelect: () => setHand(true) },
        { label: "Trích từ đề", onSelect: go("EXTRACT") },
        { label: "Sinh từ tài liệu", onSelect: go("GENERATE") },
        { label: "Gợi ý từ AI", onSelect: go("AI") },
      ]}
    />
  );
}

const FILTERS = [
  { name: "review_status", label: "Trạng thái", options: REVIEW_LABEL },
  { name: "type", label: "Loại", options: TYPE_LABEL },
  { name: "difficulty", label: "Độ khó", options: DIFF_LABEL },
  { name: "origin", label: "Nguồn", options: { MANUAL: "Soạn tay", AI_DRAFT: "AI gợi ý", EXTRACTED: "Trích từ đề", GENERATED: "Sinh từ tài liệu" } },
  { name: "topic", label: "Chủ đề" },
] as const;

function updateQuery(changes: Record<string, string>) {
  const url = new URL(window.location.href);
  for (const [key, value] of Object.entries(changes)) {
    if (value) url.searchParams.set(key, value);
    else url.searchParams.delete(key);
  }
  if (url.href !== window.location.href) window.history.pushState(null, "", url);
}

function Bank({ courseId, code, isTeacher }: { courseId: string; code: string; isTeacher: boolean }) {
  const params = useSearchParams();
  const { identity } = useSession();
  const [status, type, difficulty, origin, topic] = FILTERS.map(({ name }) => params.get(name) ?? "");
  const q = params.get("q") ?? "";
  const [search, setSearch] = useState({ q, text: q });
  if (search.q !== q) setSearch({ q, text: q }); // Back/Forward thắng nháp tìm kiếm, không làm mất focus.
  const text = search.q === q ? search.text : q;
  const wide = useMinWidth(720);
  const [sheet, setSheet] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [creating, setCreating] = useState<Creating>(null);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [failed, setFailed] = useState<Map<string, string>>(new Map());
  const [hidden, setHidden] = useState<Set<string>>(new Set()); // đang chờ gửi "Loại" (cửa sổ hoàn tác)
  const undo = useUndoLine();

  useEffect(() => {
    const value = text.trim();
    if (value === q) return;
    const t = setTimeout(() => updateQuery({ q: value }), 250);
    const backOrForward = () => {
      clearTimeout(t);
      const restored = new URLSearchParams(window.location.search).get("q") ?? "";
      setSearch({ q: restored, text: restored });
    };
    window.addEventListener("popstate", backOrForward);
    return () => {
      clearTimeout(t);
      window.removeEventListener("popstate", backOrForward);
    };
  }, [q, text]);

  const list = useCursorList<QuestionRow>(qKey(courseId, "list", status, type, difficulty, origin, topic, q), qPath(courseId), {
    limit: 30,
    query: { review_status: status || undefined, type: type || undefined, difficulty: difficulty || undefined, origin: origin || undefined, topic: topic || undefined, q: q || undefined } });
  // «N câu chờ duyệt» là của CẢ lớp, không theo trang đã tải: một lượt lấy tối đa 100 câu chờ duyệt (còn nữa thì «100+»).
  const pend = useQuery({ queryKey: qKey(courseId, "pending"), queryFn: async ({ signal }) => (await apiClient.get<{ items: unknown[]; next_cursor: string | null }>(qPath(courseId), { signal, query: { review_status: "PENDING", limit: 100 } })).data });
  const refreshAll = () => { void list.refetch(); void pend.refetch(); };
  const topics = useMemo(() => [...new Set(list.items.map((r) => r.topic))].sort((a, b) => a.localeCompare(b, "vi")), [list.items]);
  const active = FILTERS.filter(({ name }) => params.get(name));
  const filtered = active.length > 0 || Boolean(q);
  const fields = (
    <div className={s.filters}>
      {FILTERS.map((filter) => (
        <Field key={filter.name} label={filter.label}>
          {(id) => (
            <Select id={id} autoFocus={filter.name === "review_status"} value={params.get(filter.name) ?? ""} onChange={(e) => updateQuery({ [filter.name]: e.target.value })}>
              <option value="">Tất cả</option>
              {("options" in filter ? Object.entries(filter.options) : [...new Set(topic ? [topic, ...topics] : topics)].map((t) => [t, t]))
                .map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </Select>
          )}
        </Field>
      ))}
    </div>
  );

  const columns: Column<QuestionRow>[] = [
    {
      key: "title",
      header: "Câu hỏi",
      primary: true,
      render: (r) => (
        <span className={s.titleCell}>
          <span className={s.text}>{r.title}</span>
          {failed.get(r.id) && <span className={s.rowFail} role="alert">{failed.get(r.id)}</span>}
        </span>
      ) },
    { key: "topic", header: "Chủ đề", width: "140px", render: (r) => <span className={s.meta}>{r.topic}</span> },
    { key: "type", header: "Loại", width: "120px", render: (r) => <span className={s.meta}>{TYPE_LABEL[r.type]}</span> },
    { key: "difficulty", header: "Độ khó", width: "90px", render: (r) => <span className={s.meta}>{DIFF_LABEL[r.difficulty]}</span> },
    { key: "status", header: "Trạng thái", mobileLabel: "", width: "130px", render: (r) => <StatusText tone={REVIEW_TONE[r.review_status]}>{REVIEW_LABEL[r.review_status]}</StatusText> },
    { key: "origin", header: "Nguồn", width: "100px", render: (r) => <span className={s.meta}>{ORIGIN_LABEL[r.origin]}</span> },
    { key: "used", header: "Dùng trong", mobileLabel: "", width: "110px", align: "end", render: (r) => <span className={s.meta}>{r.used_in_exams > 0 ? `${r.used_in_exams} bài thi` : "—"}</span> },
  ];

  const clearFilters = () => updateQuery(Object.fromEntries(FILTERS.map(({ name }) => [name, ""])));
  const rows = useMemo(() => list.items.filter((r) => !hidden.has(r.id)), [list.items, hidden]);
  const pending = pend.data ? `${pend.data.items.length}${pend.data.next_cursor ? "+" : ""}` : null;
  const hasPending = pend.data ? pend.data.items.length > 0 : false;
  return (
    <Page kind="work">
      <PageHeader
        title="Ngân hàng câu hỏi"
        meta={[hasPending ? <span key="m0">{pending} câu chờ duyệt</span> : undefined]}
        primary={{ label: "Tạo câu hỏi", icon: <Plus aria-hidden />, menu: (close) => <CreateMenu close={close} pick={setCreating} /> }}
      />
      {undo.node}
      {creating === "EXTRACT" && <ExtractPanel courseId={courseId} onCancel={() => setCreating(null)} onDone={(n) => { refreshAll(); undo.push(n > 0 ? `Đã trích ${n} câu · đang chờ bạn duyệt` : "Chưa trích được câu nào. Xem lý do bên dưới."); }} />}
      {creating === "GENERATE" && <GeneratePanel courseId={courseId} onCancel={() => setCreating(null)} onDone={(n) => { refreshAll(); undo.push(n > 0 ? `Đã sinh ${n} câu · đang chờ bạn duyệt` : "Chưa sinh được câu nào. Xem lý do bên dưới."); }} />}
      {creating === "AI" && <SuggestPanel courseId={courseId} onCancel={() => setCreating(null)} onDone={(n) => { setCreating(null); undo.push(n > 0 ? `AI đã soạn ${n} câu nháp · đang chờ bạn duyệt` : "AI chưa có câu nào hợp lệ — thử đổi chủ đề hoặc thêm văn bản nguồn"); }} />}

      <Panel fault={list.isError && !list.isFetchNextPageError ? <ApiErrorNotice error={list.error} showTechnical onRetry={() => void list.refetch()} /> : null}>
      <Toolbar alignEnd>
        <Field label="Tìm câu hỏi" className={s.search}>{(id) => <Input id={id} type="search" placeholder="Tiêu đề…" value={text} maxLength={100} onChange={(e) => setSearch({ q, text: e.target.value })} />}</Field>
        {wide ? (
          <Popover label="Bộ lọc" align="start" width={280} trigger={({ toggle, "aria-expanded": expanded, "aria-haspopup": hasPopup }) => (
            <Button aria-expanded={expanded} aria-haspopup={hasPopup} icon={<SlidersHorizontal aria-hidden />} onClick={toggle}>Bộ lọc</Button>
          )}>{fields}</Popover>
        ) : (
          <>
            <Button icon={<SlidersHorizontal aria-hidden />} aria-haspopup="dialog" aria-expanded={sheet} onClick={(ev) => {
              ev.currentTarget.focus({ preventScroll: true }); // Safari không tự focus nút khi chạm.
              setSheet(true);
            }}>Bộ lọc</Button>
            <Drawer sheet open={sheet} onClose={() => setSheet(false)} title="Bộ lọc" footer={<Button variant="primary" onClick={() => setSheet(false)}>Xong</Button>}>
              {fields}
            </Drawer>
          </>
        )}
        {active.map((filter) => {
          const value = params.get(filter.name)!;
          const label = "options" in filter ? (filter.options as Record<string, string>)[value] ?? value : value;
          return (
            <Button key={filter.name} size="sm" iconEnd={<X aria-hidden />} aria-label={`Bỏ lọc ${filter.label}: ${label}`} onClick={() => updateQuery({ [filter.name]: "" })}>
              {label}
            </Button>
          );
        })}
        {active.length >= 2 && <Button size="sm" variant="text" onClick={clearFilters}>Bỏ lọc</Button>}
      </Toolbar>

      {sel.size > 0 && <BulkBar courseId={courseId} selected={sel} topics={topics} onSelected={setSel} onFailed={setFailed} onHide={setHidden} onChanged={refreshAll} undo={undo} />}

      <PageState
        query={list}
        isEmpty={() => list.items.length === 0}
        loading={<Skeleton lines={10} />}
        empty={
          filtered ? (
            <EmptyState title="Không có câu hỏi khớp bộ lọc" />
          ) : (
            <EmptyState title="Chưa có câu hỏi" />
          )
        }
        showTechnical
      >
        <DataTable
          caption={`Ngân hàng câu hỏi lớp ${code}`}
          columns={columns}
          rows={rows}
          rowKey={(r) => r.id}
          selection={{ selected: sel, onChange: setSel }}
          onRowClick={(r) => setOpenId(r.id)}
          activeKey={openId ?? undefined}
          mobile="list"
          pagination={cursorPagination(list)}
        />
      </PageState>
      </Panel>

      <Drawer open={creating === "MCQ" || creating === "CODE"} wide onClose={() => setCreating(null)} title={creating === "CODE" ? "Bài lập trình mới" : "Câu trắc nghiệm mới"}>
        {(creating === "MCQ" || creating === "CODE") && (
          <QuestionForm
            courseId={courseId}
            userId={identity?.sub}
            createType={creating === "CODE" ? "CODE" : "MCQ_SINGLE"}
            onCancel={() => setCreating(null)}
            onSaved={(d) => {
              setCreating(null);
              refreshAll();
              setOpenId(d.id);
              undo.push(`Đã tạo câu hỏi "${d.title}" ở trạng thái Nháp`);
            }}
          />
        )}
      </Drawer>

      {openId && (
        <QuestionReview
          key={openId}
          courseId={courseId}
          id={openId}
          userId={identity?.sub}
          canEditTests={isTeacher}
          onClose={() => setOpenId(null)}
          onOpen={setOpenId}
          onChanged={(note) => {
            refreshAll();
            if (note) undo.push(note);
          }}
        />
      )}
    </Page>
  );
}
