"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  History,
  Play,
  RefreshCcw,
  Save,
  Search,
} from "lucide-react";
import { useKassSession } from "@/components/kass/AppShell";
import {
  completeStocktake,
  createStocktake,
  formatUnitName,
  getReadableError,
  getStocktakes,
  updateStocktake,
} from "@/lib/kass/client-api";
import type { KassStocktake, KassStocktakeLine, StocktakesResponse } from "@/lib/kass/client-types";

type CountValues = Record<string, string>;

const STOCKTAKE_PAGE_SIZE = 20;

function quantityText(value: number) {
  return Number(value).toLocaleString("mn-MN", { maximumFractionDigits: 3 });
}

function formatDate(value?: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return `${date.getFullYear()} оны ${date.getMonth() + 1}-р сарын ${date.getDate()}`;
}

function formatDateTime(value?: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const time = `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
  return `${formatDate(value)}, ${time}`;
}

function valuesFromStocktake(stocktake: KassStocktake | null): CountValues {
  return Object.fromEntries(
    (stocktake?.lines ?? []).map((line) => [String(line.product_id), line.counted_quantity === null ? "" : String(line.counted_quantity)]),
  );
}

function varianceFor(line: KassStocktakeLine, values: CountValues) {
  const raw = values[String(line.product_id)];
  if (raw === undefined || raw === "") return null;
  const counted = Number(raw);
  return Number.isFinite(counted) ? Math.round((counted - line.expected_quantity) * 1000) / 1000 : null;
}

function varianceClass(variance: number | null) {
  if (variance === null || variance === 0) return "neutral";
  return variance < 0 ? "negative" : "positive";
}

export default function StocktakesPage() {
  const { userName } = useKassSession();
  const [data, setData] = useState<StocktakesResponse | null>(null);
  const [active, setActive] = useState<KassStocktake | null>(null);
  const [counts, setCounts] = useState<CountValues>({});
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [note, setNote] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [starting, setStarting] = useState(false);
  const [completing, setCompleting] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const listTopRef = useRef<HTMLDivElement | null>(null);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const response = await getStocktakes();
      setData(response);
      setActive(response.active_stocktake);
      setCounts(valuesFromStocktake(response.active_stocktake));
      setNote(response.active_stocktake?.note ?? "");
      setDirty(false);
    } catch (loadError) {
      setError(getReadableError(loadError));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  const countableLines = useMemo(
    () => (active?.lines ?? []).filter((line) => line.expected_quantity > 0 || Number(line.counted_quantity ?? 0) > 0),
    [active],
  );

  const visibleLines = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    if (!normalized) return countableLines;
    return countableLines.filter((line) =>
      `${line.product_name} ${line.category ?? ""}`.toLowerCase().includes(normalized),
    );
  }, [countableLines, query]);

  const totalPages = Math.max(1, Math.ceil(visibleLines.length / STOCKTAKE_PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pageStart = (currentPage - 1) * STOCKTAKE_PAGE_SIZE;
  const pagedLines = visibleLines.slice(pageStart, pageStart + STOCKTAKE_PAGE_SIZE);

  useEffect(() => {
    setPage(1);
  }, [query, active?.stocktake_id]);

  function changePage(nextPage: number) {
    setPage(Math.max(1, Math.min(totalPages, nextPage)));
    window.requestAnimationFrame(() => listTopRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }

  const summary = useMemo(() => {
    const lines = countableLines;
    const counted = lines.filter((line) => counts[String(line.product_id)] !== "" && counts[String(line.product_id)] !== undefined).length;
    const different = lines.filter((line) => {
      const variance = varianceFor(line, counts);
      return variance !== null && variance !== 0;
    }).length;
    const netVariance = lines.reduce((sum, line) => sum + (varianceFor(line, counts) ?? 0), 0);
    return { total: lines.length, counted, different, netVariance };
  }, [countableLines, counts]);

  const nextDueDate = data?.next_due_at ? new Date(data.next_due_at) : null;
  const overdue = Boolean(nextDueDate && nextDueDate.getTime() <= Date.now() && !active);
  const history = data?.stocktakes.filter((stocktake) => stocktake.status === "completed") ?? [];

  function setLineCount(productId: number, value: string) {
    if (value !== "" && Number(value) < 0) return;
    setCounts((current) => ({ ...current, [String(productId)]: value }));
    setDirty(true);
    setSuccess(null);
  }

  async function startStocktake() {
    setStarting(true);
    setError(null);
    setSuccess(null);
    try {
      const response = await createStocktake({ created_by: userName });
      setActive(response.stocktake);
      setCounts(valuesFromStocktake(response.stocktake));
      setNote(response.stocktake.note ?? "");
      setDirty(false);
      const refreshed = await getStocktakes();
      setData(refreshed);
    } catch (startError) {
      setError(getReadableError(startError));
    } finally {
      setStarting(false);
    }
  }

  async function saveDraft(showMessage = true) {
    if (!active || active.status !== "draft") return active;
    setSaving(true);
    setError(null);
    try {
      const response = await updateStocktake(active.stocktake_id, {
        note,
        counts: active.lines.map((line) => {
          const value = counts[String(line.product_id)];
          return {
            product_id: line.product_id,
            counted_quantity: line.expected_quantity <= 0 && (value === "" || value === undefined) ? 0 : value === "" || value === undefined ? null : Number(value),
          };
        }),
      });
      setActive(response.stocktake);
      setDirty(false);
      if (showMessage) setSuccess("Тооллогын явц хадгалагдлаа.");
      return response.stocktake;
    } catch (saveError) {
      setError(getReadableError(saveError));
      return null;
    } finally {
      setSaving(false);
    }
  }

  async function finishStocktake() {
    if (!active) return;
    if (summary.counted !== summary.total) {
      setError(`Тоолоогүй ${summary.total - summary.counted} бараа байна.`);
      return;
    }
    const ok = window.confirm(
      `Тооллогыг баталгаажуулах уу? Зөрүүтэй ${summary.different} барааны Odoo үлдэгдэл бодит тоонд шилжинэ.`,
    );
    if (!ok) return;

    setCompleting(true);
    setError(null);
    setSuccess(null);
    try {
      const hasHiddenUncountedLines = active.lines.some((line) => line.expected_quantity <= 0 && line.counted_quantity === null);
      if (active.status === "draft" && (dirty || hasHiddenUncountedLines)) {
        const saved = await saveDraft(false);
        if (!saved) return;
      }
      const response = await completeStocktake(active.stocktake_id);
      setActive(null);
      setCounts({});
      setNote("");
      setDirty(false);
      setSuccess(`Тооллого баталгаажлаа. ${summary.different} барааны зөрүү шалгагдлаа.`);
      const refreshed = await getStocktakes();
      setData(refreshed);
    } catch (completeError) {
      setError(getReadableError(completeError));
      const refreshed = await getStocktakes().catch(() => null);
      if (refreshed) {
        setData(refreshed);
        setActive(refreshed.active_stocktake);
        setCounts(valuesFromStocktake(refreshed.active_stocktake));
      }
    } finally {
      setCompleting(false);
    }
  }

  return (
    <div className="page-stack stocktake-page" data-testid="stocktake-page">
      <section className="content-panel stocktake-hero">
        <div className="panel-toolbar">
          <div>
            <p className="eyebrow">Агуулах</p>
            <div className="heading-line">
              <h2>Бараа тооллого</h2>
              <span className={overdue ? "status-pill warning" : "status-pill success"}>
                {active ? "Тооллого үргэлжилж байна" : overdue ? "Тоолох хугацаа болсон" : "Хуваарийн дагуу"}
              </span>
            </div>
            <p className="muted-text stocktake-intro">
              15 хоног тутам бодит үлдэгдлээ оруулж, зөрүүг нэг дор хянаад баталгаажуулна.
            </p>
          </div>
          <div className="toolbar-actions">
            <button className="secondary-button" type="button" onClick={load} disabled={loading || saving || completing}>
              <RefreshCcw size={16} aria-hidden="true" />
              <span>Шинэчлэх</span>
            </button>
            {!active ? (
              <button className="primary-button" type="button" onClick={startStocktake} disabled={starting || loading} data-testid="start-stocktake-button">
                <Play size={16} aria-hidden="true" />
                <span>{starting ? "Бэлдэж байна" : "Тооллого эхлүүлэх"}</span>
              </button>
            ) : null}
          </div>
        </div>

        <div className="stocktake-schedule-grid">
          <div className="stocktake-schedule-item">
            <CalendarClock size={20} aria-hidden="true" />
            <span>Дараагийн хугацаа</span>
            <strong>{active ? "Одоо үргэлжилж байна" : formatDate(data?.next_due_at)}</strong>
          </div>
          <div className="stocktake-schedule-item">
            <CheckCircle2 size={20} aria-hidden="true" />
            <span>Сүүлд дууссан</span>
            <strong>{formatDate(data?.last_completed_at)}</strong>
          </div>
          <div className="stocktake-schedule-item">
            <History size={20} aria-hidden="true" />
            <span>Давтамж</span>
            <strong>{data?.interval_days ?? 15} хоног тутам</strong>
          </div>
        </div>
      </section>

      {error ? (
        <div className="state-box error-state" role="alert">
          <strong>Үйлдлийг гүйцэтгэж чадсангүй</strong>
          <p>{error}</p>
        </div>
      ) : null}
      {success ? (
        <div className="state-box success-state" role="status">
          <strong>{success}</strong>
        </div>
      ) : null}

      {loading ? (
        <section className="content-panel"><div className="row-skeleton" /><div className="row-skeleton" /><div className="row-skeleton" /></section>
      ) : active ? (
        <section className="content-panel" data-testid="active-stocktake-panel">
          <div className="panel-toolbar stocktake-work-toolbar">
            <div>
              <p className="eyebrow">Идэвхтэй тооллого</p>
              <h3>{formatDateTime(active.started_at)}</h3>
              <p className="muted-text">Тоологч: {active.created_by || "Нэргүй"}</p>
            </div>
            <div className="toolbar-actions">
              {active.status === "draft" ? (
                <button className="secondary-button" type="button" onClick={() => void saveDraft()} disabled={saving || !dirty} data-testid="save-stocktake-button">
                  <Save size={16} aria-hidden="true" />
                  <span>{saving ? "Хадгалж байна" : dirty ? "Явц хадгалах" : "Хадгалагдсан"}</span>
                </button>
              ) : null}
              <button className="primary-button" type="button" onClick={finishStocktake} disabled={saving || completing} data-testid="complete-stocktake-button">
                <ClipboardCheck size={16} aria-hidden="true" />
                <span>{completing ? "Баталгаажуулж байна" : active.status === "applying" ? "Үргэлжлүүлж дуусгах" : "Тооллого батлах"}</span>
              </button>
            </div>
          </div>

          <div className="report-kpi-grid stocktake-kpi-grid">
            <div className="metric"><span>Нийт бараа</span><strong>{summary.total}</strong></div>
            <div className="metric"><span>Тоолсон</span><strong>{summary.counted} / {summary.total}</strong></div>
            <div className={summary.different ? "metric warning-metric" : "metric"}><span>Зөрүүтэй</span><strong>{summary.different}</strong></div>
            <div className="metric"><span>Нийт зөрүү</span><strong>{summary.netVariance > 0 ? "+" : ""}{quantityText(summary.netVariance)}</strong></div>
          </div>

          <div className="stocktake-progress" aria-label={`Тооллогын явц ${summary.counted}/${summary.total}`}>
            <div style={{ width: `${summary.total ? (summary.counted / summary.total) * 100 : 0}%` }} />
          </div>

          <div className="stocktake-controls" ref={listTopRef}>
            <label className="search-box list-search">
              <Search size={18} aria-hidden="true" />
              <input type="search" placeholder="Нэр, ангиллаар хайх" value={query} onChange={(event) => setQuery(event.target.value)} />
            </label>
            <span className="soft-pill">
              {visibleLines.length
                ? `${pageStart + 1}–${Math.min(pageStart + STOCKTAKE_PAGE_SIZE, visibleLines.length)} / ${visibleLines.length}`
                : "0 бараа"}
            </span>
          </div>

          {visibleLines.length ? (
            <>
              <div className="stocktake-card-list">
                {pagedLines.map((line) => {
                  const variance = varianceFor(line, counts);
                  return (
                    <article className="stocktake-card" key={line.product_id}>
                      <div className="stocktake-line-title"><strong>{line.product_name}</strong>{line.category ? <span>{line.category}</span> : null}</div>
                      <div className="stocktake-expected"><span>Системд</span><strong>{quantityText(line.expected_quantity)} {formatUnitName(line.uom_name)}</strong></div>
                      <label className="stocktake-count-field"><span>Бодит тоо</span><input type="number" min="0" step="any" inputMode="decimal" value={counts[String(line.product_id)] ?? ""} onChange={(event) => setLineCount(line.product_id, event.target.value)} disabled={active.status !== "draft"} /></label>
                      <button className="secondary-button compact-button" type="button" onClick={() => setLineCount(line.product_id, String(line.expected_quantity))} disabled={active.status !== "draft"}><Check size={15} aria-hidden="true" /><span>Таарсан</span></button>
                      <div className={`stocktake-variance ${varianceClass(variance)}`}><span>Зөрүү</span><strong>{variance === null ? "—" : `${variance > 0 ? "+" : ""}${quantityText(variance)}`}</strong></div>
                    </article>
                  );
                })}
              </div>

              <div className="table-wrap stocktake-table-wrap">
                <table className="data-table stocktake-table">
                  <thead><tr><th>Бараа</th><th>Ангилал</th><th>Системд</th><th>Бодит тоо</th><th>Зөрүү</th><th>Түргэн</th></tr></thead>
                  <tbody>
                    {pagedLines.map((line) => {
                      const variance = varianceFor(line, counts);
                      return (
                        <tr key={line.product_id} className={variance !== null && variance !== 0 ? "row-has-variance" : undefined}>
                          <td><strong>{line.product_name}</strong></td>
                          <td>{line.category || "—"}</td>
                          <td><strong>{quantityText(line.expected_quantity)}</strong> {formatUnitName(line.uom_name)}</td>
                          <td><input className="stocktake-table-input" aria-label={`${line.product_name} бодит тоо`} type="number" min="0" step="any" inputMode="decimal" value={counts[String(line.product_id)] ?? ""} onChange={(event) => setLineCount(line.product_id, event.target.value)} disabled={active.status !== "draft"} data-testid={`stocktake-count-${line.product_id}`} /></td>
                          <td><strong className={`variance-value ${varianceClass(variance)}`}>{variance === null ? "—" : `${variance > 0 ? "+" : ""}${quantityText(variance)}`}</strong></td>
                          <td><button className="secondary-button compact-button" type="button" onClick={() => setLineCount(line.product_id, String(line.expected_quantity))} disabled={active.status !== "draft"}><Check size={15} aria-hidden="true" /><span>Таарсан</span></button></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <div className="stocktake-list-empty" role="status">
              <Search size={22} aria-hidden="true" />
              <span>Хайлтад тохирох бараа олдсонгүй.</span>
            </div>
          )}

          {totalPages > 1 ? (
            <nav className="stocktake-pagination" aria-label="Тооллогын хуудас" data-testid="stocktake-pagination">
              <button className="secondary-button compact-button" type="button" onClick={() => changePage(currentPage - 1)} disabled={currentPage === 1}>
                <ChevronLeft size={16} aria-hidden="true" />
                <span>Өмнөх</span>
              </button>
              <span><strong>{currentPage}</strong> / {totalPages} хуудас</span>
              <button className="secondary-button compact-button" type="button" onClick={() => changePage(currentPage + 1)} disabled={currentPage === totalPages}>
                <span>Дараах</span>
                <ChevronRight size={16} aria-hidden="true" />
              </button>
            </nav>
          ) : null}

          <label className="field stocktake-note"><span>Тэмдэглэл (заавал биш)</span><textarea rows={3} value={note} onChange={(event) => { setNote(event.target.value); setDirty(true); }} disabled={active.status !== "draft"} placeholder="Жишээ: Савлагаа гэмтсэн 2 ширхэгийг тусад нь тэмдэглэв." /></label>
        </section>
      ) : (
        <section className="content-panel stocktake-empty">
          <ClipboardCheck size={34} aria-hidden="true" />
          <div><h3>{overdue ? "Тооллого хийх хугацаа боллоо" : "Идэвхтэй тооллого алга"}</h3><p>Эхлүүлэхэд агуулахын одоогийн бараа, үлдэгдэл автоматаар бэлэн болно.</p></div>
          <button className="primary-button" type="button" onClick={startStocktake} disabled={starting} data-testid="empty-start-stocktake-button"><Play size={16} aria-hidden="true" /><span>{starting ? "Бэлдэж байна" : "Тооллого эхлүүлэх"}</span></button>
        </section>
      )}

      <section className="content-panel">
        <div className="panel-toolbar"><div><p className="eyebrow">Түүх</p><h3>Өмнөх тооллогууд</h3></div><span className="soft-pill">{history.length} удаа</span></div>
        {history.length ? (
          <div className="stocktake-history-list">
            {history.slice(0, 10).map((stocktake) => {
              const differences = stocktake.lines.filter((line) => Number(line.counted_quantity) !== line.expected_quantity).length;
              return <div className="stocktake-history-row" key={stocktake.stocktake_id}><div><strong>{formatDateTime(stocktake.completed_at)}</strong><span>{stocktake.created_by || "Нэргүй"} · {stocktake.lines.length} бараа</span></div><span className={differences ? "status-pill warning" : "status-pill success"}>{differences ? `${differences} зөрүү` : "Зөрүүгүй"}</span></div>;
            })}
          </div>
        ) : <div className="compact-empty"><History size={22} aria-hidden="true" /><span>Дууссан тооллого одоогоор алга.</span></div>}
      </section>
    </div>
  );
}

