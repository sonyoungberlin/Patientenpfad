"use client";

import { useEffect, useState } from "react";

export type OrganizationPlanKind = "wish" | "staffing" | "operational" | "variant";
export type OrganizationPlanListItem = {
  id: string;
  title: string;
  start_date: string;
  end_date: string;
  source_template_title: string | null;
  updated_at: string;
  version: number;
  archived_at: string | null;
  kind: OrganizationPlanKind;
};

type Props = {
  canManage: boolean;
  selectedId: string | null;
  startDate: string;
  endDate: string;
  busy?: boolean;
  opening?: boolean;
  refreshKey?: number;
  onSelect: (id: string) => void;
  onCreateNew?: () => void;
  onPlanUpdated?: (plan: OrganizationPlanListItem) => void;
  onPlanDeleted?: (id: string) => void;
  onBeforePlanMutation?: (id: string, action: "archive" | "delete") => boolean;
};

const CATEGORIES: { id: OrganizationPlanKind; label: string }[] = [
  { id: "wish", label: "Wunschorganisation" },
  { id: "staffing", label: "Personalbesetzung" },
  { id: "operational", label: "Operative Pläne" },
  { id: "variant", label: "Varianten" },
];

function dateLabel(value: string): string {
  const date = value.slice(0, 10);
  return new Intl.DateTimeFormat("de-DE", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(`${date}T00:00:00.000Z`));
}

export default function OrganizationPlanPicker({ canManage, selectedId, startDate, endDate, busy = false, opening = false,
  refreshKey = 0, onSelect, onCreateNew, onPlanUpdated, onPlanDeleted, onBeforePlanMutation }: Props) {
  const [kind, setKind] = useState<OrganizationPlanKind>("wish");
  const [archived, setArchived] = useState(false);
  const [range, setRange] = useState({ from: startDate, until: endDate });
  const [appliedRange, setAppliedRange] = useState({ from: startDate, until: endDate });
  const [plans, setPlans] = useState<OrganizationPlanListItem[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    setRange({ from: startDate, until: endDate });
    setAppliedRange({ from: startDate, until: endDate });
  }, [startDate, endDate]);

  useEffect(() => {
    if (!canManage && kind === "variant") setKind("wish");
  }, [canManage, kind]);

  function pageUrl(pageNumber: number): string {
    const params = new URLSearchParams({ kind, page: String(pageNumber), pageSize: "30" });
    if (archived) params.set("archived", "true");
    if (kind === "operational") {
      if (appliedRange.from) params.set("from", appliedRange.from);
      if (appliedRange.until) params.set("until", appliedRange.until);
    }
    return `/api/office/organization-plans?${params}`;
  }

  useEffect(() => {
    const controller = new AbortController();
    setPlans([]);
    setPage(1);
    setHasMore(false);
    setLoading(true);
    setError("");
    void fetch(pageUrl(1), { cache: "no-store", signal: controller.signal }).then(async (response) => {
      const result = await response.json();
      if (!response.ok || !result.ok) throw new Error(result.error ?? "Pläne konnten nicht geladen werden.");
      setPlans(Array.isArray(result.plans) ? result.plans as OrganizationPlanListItem[] : []);
      setPage(typeof result.page === "number" ? result.page : 1);
      setHasMore(Boolean(result.hasMore));
    }).catch((reason: unknown) => {
      if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : "Pläne konnten nicht geladen werden.");
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [kind, archived, appliedRange.from, appliedRange.until, refreshKey, revision]);

  async function loadMore() {
    if (loadingMore || !hasMore) return;
    setLoadingMore(true);
    setError("");
    try {
      const response = await fetch(pageUrl(page + 1), { cache: "no-store" });
      const result = await response.json();
      if (!response.ok || !result.ok) throw new Error(result.error ?? "Weitere Pläne konnten nicht geladen werden.");
      setPlans((current) => [...current, ...(Array.isArray(result.plans) ? result.plans as OrganizationPlanListItem[] : [])]);
      setPage(typeof result.page === "number" ? result.page : page + 1);
      setHasMore(Boolean(result.hasMore));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Weitere Pläne konnten nicht geladen werden.");
    } finally {
      setLoadingMore(false);
    }
  }

  async function updatePlan(plan: OrganizationPlanListItem, action: "rename" | "archive" | "restore", title?: string) {
    if (action === "archive" && onBeforePlanMutation && !onBeforePlanMutation(plan.id, action)) return;
    setError("");
    try {
      const response = await fetch(`/api/office/organization-plans/${encodeURIComponent(plan.id)}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, version: plan.version, ...(action === "rename" ? { title } : {}) }),
      });
      const result = await response.json();
      if (!response.ok || !result.ok) throw new Error(result.error ?? "Planaktion konnte nicht ausgeführt werden.");
      onPlanUpdated?.({ ...plan, title: result.plan.title, version: result.plan.version,
        archived_at: result.plan.archived_at ?? null, updated_at: result.plan.updated_at });
      setEditingId(null);
      if (action === "restore") setArchived(false);
      setRevision((value) => value + 1);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Planaktion konnte nicht ausgeführt werden.");
    }
  }

  async function deletePlan(plan: OrganizationPlanListItem) {
    if (onBeforePlanMutation && !onBeforePlanMutation(plan.id, "delete")) return;
    const linkWarning = plan.kind === "operational" ? " Der bestehende Teamlink wird danach ungültig." : "";
    if (!window.confirm(`„${plan.title}“ endgültig löschen? Diese Aktion kann nicht rückgängig gemacht werden.${linkWarning}`)) return;
    setError("");
    try {
      const response = await fetch(`/api/office/organization-plans/${encodeURIComponent(plan.id)}`, {
        method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ version: plan.version }),
      });
      const result = await response.json();
      if (!response.ok || !result.ok) {
        const dependentTitles = Array.isArray(result.dependencies) ? result.dependencies.map((dependency: { title: string }) => dependency.title).join(", ") : "";
        throw new Error(dependentTitles ? `${result.error} Abhängige Pläne: ${dependentTitles}.` : result.error ?? "Plan konnte nicht gelöscht werden.");
      }
      setPlans((current) => current.filter(({ id }) => id !== plan.id));
      onPlanDeleted?.(plan.id);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Plan konnte nicht gelöscht werden.");
    }
  }

  const categories = canManage ? CATEGORIES : CATEGORIES.filter(({ id }) => id !== "variant");
  return <section className="organization-plan-picker" aria-label="Gespeicherte Organisationspläne">
    <div className="organization-plan-picker-tabs" role="group" aria-label="Planart">
      {categories.map((category) => <button key={category.id} type="button" aria-pressed={kind === category.id}
        onClick={() => setKind(category.id)}>{category.label}</button>)}
    </div>
    {kind === "operational" && <div className="organization-plan-picker-period">
      <label>Von <input type="date" value={range.from} onChange={(event) => setRange((current) => ({ ...current, from: event.target.value }))} /></label>
      <label>Bis <input type="date" min={range.from} value={range.until} onChange={(event) => setRange((current) => ({ ...current, until: event.target.value }))} /></label>
      <button type="button" disabled={range.from > range.until || loading} onClick={() => setAppliedRange(range)}>Zeitraum anwenden</button>
    </div>}
    {canManage && <label className="organization-plan-picker-archived"><input type="checkbox" checked={archived}
      onChange={(event) => setArchived(event.target.checked)} />Archivierte Pläne anzeigen</label>}
    {canManage && onCreateNew && <button type="button" className="organization-plan-picker-new" disabled={busy || opening}
      onClick={onCreateNew}>Neuen Plan beginnen</button>}
    {loading && <p role="status">Pläne werden geladen …</p>}
    {!loading && !plans.length && <p className="organization-plan-picker-empty">{archived ? "Keine archivierten Pläne in dieser Kategorie." : "Keine Pläne in dieser Kategorie."}</p>}
    <ul className="organization-plan-picker-list">
      {plans.map((plan) => <li key={plan.id} aria-current={selectedId === plan.id ? "true" : undefined}>
        <button type="button" className="organization-plan-picker-open" disabled={busy || Boolean(plan.archived_at)} onClick={() => onSelect(plan.id)}>
          <strong>{plan.title}</strong>
          <small>{dateLabel(plan.start_date)} – {dateLabel(plan.end_date)} · Version {plan.version}{plan.archived_at ? " · Archiviert" : ""}</small>
        </button>
        {canManage && !busy && !opening && <div className="organization-plan-picker-actions">
          {editingId === plan.id ? <form onSubmit={(event) => { event.preventDefault(); void updatePlan(plan, "rename", editTitle); }}>
            <label>Neuer Titel<input autoFocus maxLength={100} value={editTitle} onChange={(event) => setEditTitle(event.target.value)} /></label>
            <button type="submit" disabled={!editTitle.trim()}>Speichern</button>
            <button type="button" onClick={() => setEditingId(null)}>Abbrechen</button>
          </form> : <>
            <button type="button" onClick={() => { setEditingId(plan.id); setEditTitle(plan.title); }}>Umbenennen</button>
            {plan.archived_at
              ? <button type="button" onClick={() => void updatePlan(plan, "restore")}>Wiederherstellen</button>
              : <button type="button" onClick={() => void updatePlan(plan, "archive")}>Archivieren</button>}
            <button type="button" className="button-danger" onClick={() => void deletePlan(plan)}>Löschen</button>
          </>}
        </div>}
      </li>)}
    </ul>
    {error && <p role="alert">{error}</p>}
    {hasMore && <button type="button" className="organization-plan-picker-more" onClick={() => void loadMore()} disabled={loadingMore}>
      {loadingMore ? "Weitere Pläne werden geladen …" : "Weitere Pläne laden"}
    </button>}
  </section>;
}