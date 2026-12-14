"use client";

import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { Fragment, useState } from "react";
import { cursorPagination, useCursorList } from "@/shared/data";
import { ApiErrorNotice } from "@/shared/data/ApiErrorNotice";
import { formatTimestamp, formatWhen } from "@/shared/lib/datetime";
import { X } from "lucide-react";
import { Button, type Column, DataTable, EmptyState, Field, OverflowMenu, Page, PageHeader, PageState, Panel, SegmentedControl, Select, Toolbar } from "@/shared/ui";
import { AUDIT_ENTITY_GROUPS, auditAction, auditEntity, auditField } from "./auditLabels";
import s from "./admin.module.css";

type Row = {
  id: string; at: string; actor_id: string | null; actor_name: string | null; actor_role: string | null;
  entity: string; entity_id: string; action: string; course_id: string | null; trace_id: string | null; changed_fields: string[];
};
type Range = "24h" | "7d" | "30d";
type Person = { id: string; label: string };
type Filter = { range: Range; entity: string; person: Person | null; from: string };
const RANGE_MS: Record<Range, number> = { "24h": 86_400_000, "7d": 7 * 86_400_000, "30d": 30 * 86_400_000 };
const FRESH_MS = 60_000;
const ROLE: Record<string, string> = { ADMIN: "Quản trị", TEACHER: "Giảng viên", TA: "Trợ giảng", STUDENT: "Sinh viên" };

const auditKey = ({ range, entity, person }: Omit<Filter, "from">) => ["admin", "audit", range, entity, person?.id ?? ""] as const;

function withFrom(client: QueryClient, filter: Omit<Filter, "from">): Filter {
  const now = Date.now();
  let from = new Date(now - RANGE_MS[filter.range]).toISOString();
  let newest = now - FRESH_MS;
  // Con trỏ được ký theo `from`: khi dùng lại dữ liệu phải mang cả mốc của trang đầu.
  for (const q of client.getQueryCache().findAll({ queryKey: auditKey(filter) })) {
    const cachedFrom = q.queryKey.at(-1);
    if (q.state.dataUpdatedAt > newest && typeof cachedFrom === "string") {
      from = cachedFrom;
      newest = q.state.dataUpdatedAt;
    }
  }
  return { ...filter, from };
}

const personLabel = (r: Row) => (r.actor_name ? `${r.actor_name}${r.actor_role ? ` · ${ROLE[r.actor_role] ?? r.actor_role}` : ""}` : "Hệ thống");
const displayLabel = (label: string | undefined, code: string) => label ?? <code className={s.mono}>{code}</code>;
const entityLabel = (r: Row) => displayLabel(auditEntity(r.entity), r.entity);
const actionLabel = (r: Row) => displayLabel(auditAction(r.action), r.action);

function AuditTime({ at }: { at: string }) {
  const exact = formatTimestamp(at);
  return (
    <Button variant="ghost" size="sm" className={s.auditTime} aria-label={exact} onClick={(e) => e.currentTarget.focus({ preventScroll: true })}>
      <time className={s.auditShort} dateTime={at}>{formatWhen(at)}</time>
      <time className={s.auditExact} dateTime={at}>{exact}</time>
    </Button>
  );
}

function ChangedFields({ fields }: { fields: string[] }) {
  const visible = fields.filter((key) => key !== "version");
  if (!visible.length) return "—";
  return (
    <>
      {visible.slice(0, 4).map((key, i) => (
        <Fragment key={`${key}-${i}`}>{i > 0 && ", "}{displayLabel(auditField(key), key)}</Fragment>
      ))}
      {visible.length > 4 && ` +${visible.length - 4}`}
    </>
  );
}

function PersonMenu({ row, pick }: { row: Row; pick: (p: Person) => void }) {
  const id = row.actor_id;
  if (!id) return null;
  const label = personLabel(row);
  return <OverflowMenu label={`Thêm hành động cho ${label}`} items={[{ label: "Chỉ xem người này", onSelect: () => pick({ id, label }) }]} />;
}

const columns = (pick: (p: Person) => void): Column<Row>[] => [
  { key: "at", header: "Thời điểm", width: "192px", render: (r) => <AuditTime at={r.at} /> },
  { key: "actor", header: "Người", primary: true, render: personLabel },
  { key: "entity", header: "Đối tượng", render: entityLabel },
  { key: "action", header: "Việc", render: actionLabel },
  { key: "fields", header: "Mục đã đổi", render: (r) => <ChangedFields fields={r.changed_fields} /> },
  { key: "menu", header: <span className="ep-sr-only">Hành động</span>, align: "end", render: (r) => <PersonMenu row={r} pick={pick} /> },
];

/** Nhật ký kiểm toán (Admin): ai làm gì trên thực thể nào, không có giá trị trước / sau. Mỗi lần mở bảng cũng được ghi lại. */
export function AdminAudit() {
  const client = useQueryClient();
  const [filter, setFilter] = useState(() => withFrom(client, { range: "7d", entity: "", person: null }));
  const { range, entity, person, from } = filter;
  const apply = (next: Partial<Omit<Filter, "from">>) => setFilter((old) => {
    const nextFilter = { ...old, ...next };
    if (nextFilter.range === old.range && nextFilter.entity === old.entity && nextFilter.person?.id === old.person?.id) return old;
    return withFrom(client, nextFilter);
  });
  const pickPerson = (p: Person) => apply({ person: p });
  const list = useCursorList<Row>([...auditKey(filter), from], "/admin/audit", {
    limit: 30,
    staleTime: FRESH_MS,
    query: { from, entity: entity || undefined, actor_id: person?.id },
  });

  return (
    <Page kind="work">
      <PageHeader title="Nhật ký" />
      <Panel fault={list.isError && list.items.length === 0 ? <ApiErrorNotice error={list.error} showTechnical onRetry={() => void list.refetch()} /> : null}>
        <div className={s.auditFilters}>
          <Toolbar alignEnd>
            <SegmentedControl label="Khoảng thời gian" value={range} onChange={(value) => apply({ range: value })} options={[{ value: "24h", label: "24 giờ" }, { value: "7d", label: "7 ngày" }, { value: "30d", label: "30 ngày" }]} />
            <Field label="Đối tượng">
              {(id) => (
                <Select id={id} value={entity} onChange={(e) => apply({ entity: e.target.value })}>
                  <option value="">Mọi đối tượng</option>
                  {AUDIT_ENTITY_GROUPS.map(([group, options]) => (
                    <optgroup key={group} label={group}>
                      {options.map(([code, label]) => <option key={code} value={code}>{label}</option>)}
                    </optgroup>
                  ))}
                </Select>
              )}
            </Field>
            {person && <Button size="sm" iconEnd={<X aria-hidden />} onClick={() => apply({ person: null })} aria-label="Bỏ lọc người">{`Người: ${person.label}`}</Button>}
          </Toolbar>
        </div>
        <PageState query={list} isEmpty={() => list.items.length === 0} empty={<EmptyState title="Không có dòng nào trong khoảng này" />} showTechnical>
          <DataTable
            caption="Nhật ký kiểm toán, mới nhất trước"
            columns={columns(pickPerson)}
            rows={list.items}
            rowKey={(r) => r.id}
            dense
            pagination={cursorPagination(list)}
            mobileRow={(r) => (
              <div className={s.auditMobile}>
                <div>
                  <div className={s.auditMain}>{actionLabel(r)} · {entityLabel(r)}</div>
                  <div className={s.auditMeta}>
                    <span>Người: {personLabel(r)}</span>
                    <span className={s.auditMoment}>Thời điểm: <AuditTime at={r.at} /></span>
                  </div>
                  <div className={s.auditFields}>Mục đã đổi: <ChangedFields fields={r.changed_fields} /></div>
                </div>
                <PersonMenu row={r} pick={pickPerson} />
              </div>
            )}
          />
        </PageState>
      </Panel>
    </Page>
  );
}
