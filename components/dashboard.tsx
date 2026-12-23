"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import {
  AlertIcon,
  ChevronIcon,
  ClockIcon,
  CloseIcon,
  CopyIcon,
  DownloadIcon,
  ExternalIcon,
  FileIcon,
  GaugeIcon,
  GlobeIcon,
  LayersIcon,
  LogoIcon,
  RefreshIcon,
  SearchIcon,
  SendIcon,
  StarIcon
} from "@/components/icons";
import type { CompanySummary, Draft, Match, SourceSummary, Stats } from "@/lib/types";

type ToastItem = { id: number; message: string; kind: "ok" | "error" | "info" };
type ModalState = { type: "match"; id: string } | { type: "draft"; id: string } | null;

interface Props {
  initialStats: Stats | null;
  initialCompanies?: CompanySummary[];
  initialMatches: Match[];
  initialDrafts: Draft[];
  initialError: string | null;
}

function num(value: unknown): string {
  const n = Number(value);
  return Number.isFinite(n) ? n.toLocaleString("en-US") : "0";
}

function shortDate(value?: string): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

function ageLabel(value?: string): string {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const days = Math.max(0, Math.floor((Date.now() - date.getTime()) / 86400000));
  if (days <= 0) return "today";
  if (days === 1) return "1d ago";
  return `${days}d ago`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Fixed-format day label so the server and the browser render the same text. */
function dayLabel(value?: string): string {
  const text = (value ?? "").slice(0, 10);
  const [year, month, day] = text.split("-").map(Number);
  if (!year || !month || !day) return "";
  return `${day} ${MONTHS[month - 1]} ${year}`;
}

function relativeAge(value?: string): string {
  if (!value) return "";
  const stamp = new Date(value).getTime();
  if (!Number.isFinite(stamp)) return "";
  const minutes = Math.max(0, Math.floor((Date.now() - stamp) / 60000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

function LastScan({ value }: { value?: string }) {
  // Relative text is client-only: computed during SSR it would differ from the
  // first client render. Until the effect runs, show the deterministic date.
  const [label, setLabel] = useState("");
  useEffect(() => {
    if (!value) {
      setLabel("");
      return;
    }
    const update = () => setLabel(relativeAge(value));
    update();
    const timer = setInterval(update, 60000);
    return () => clearInterval(timer);
  }, [value]);

  if (!value) {
    return <span className="font-semibold text-slate-600">Last scan: not recorded yet</span>;
  }
  return (
    <span className="font-semibold text-slate-600" title={value}>
      Last scan: {label || dayLabel(value)}
    </span>
  );
}

const TITLE_KEYWORDS = [
  "frontend", "front end", "front-end",
  "backend", "back end", "back-end",
  "full stack", "fullstack", "full-stack",
  "web developer", "web development", "website developer",
  "wordpress", "woocommerce", "elementor",
  "react", "next.js", "nextjs",
  "javascript", "typescript", "node.js", "nodejs",
  "php", "laravel", "shopify", "ui developer", "mern",
  "digital marketing", "digital marketer",
  "seo", "search engine optimization"
];

const LOCAL_PLACES = [
  "bangladesh", "dhaka", "chattogram", "chittagong", "sylhet", "khulna",
  "rajshahi", "barishal", "rangpur", "mymensingh", "savar", "gazipur",
  "narayanganj"
];

function hasWantedTitle(title?: string): boolean {
  const value = (title ?? "").toLowerCase();
  return TITLE_KEYWORDS.some((keyword) => value.includes(keyword));
}

function isLocalMatch(match: Match): boolean {
  if (match.work_mode) return match.work_mode === "local";
  const location = (match.location ?? "").toLowerCase();
  return LOCAL_PLACES.some((place) => location.includes(place));
}

/** Catalog name for the filter; the API already folds `ats:*` and `google_jobs:*`. */
function sourceBase(match: Match): string {
  return match.source_name || (match.source ?? "").split(":")[0];
}

function matchSourceLabel(match: Match): string {
  if (match.source_label) return match.source_label;
  const raw = (match.source ?? "").trim();
  return raw ? raw.replace(/_/g, " ") : "";
}

async function getJson<T>(url: string): Promise<T> {
  const delays = [1500, 4000];
  let lastError: unknown;
  for (let attempt = 0; attempt <= delays.length; attempt += 1) {
    let res: Response;
    try {
      res = await fetch(url, { cache: "no-store" });
    } catch (error) {
      lastError = error;
      if (attempt >= delays.length) throw error;
      await new Promise((resolve) => setTimeout(resolve, delays[attempt]));
      continue;
    }
    const type = res.headers.get("content-type") ?? "";
    const body = (type.includes("application/json")
      ? await res.json().catch(() => null)
      : null) as { error?: string; detail?: string } | null;
    if (!res.ok) {
      const message = body?.error ?? body?.detail ?? `Request failed (${res.status})`;
      if ([502, 503, 504].includes(res.status) && attempt < delays.length) {
        await new Promise((resolve) => setTimeout(resolve, delays[attempt]));
        continue;
      }
      throw new Error(message);
    }
    return body as T;
  }
  throw lastError instanceof Error ? lastError : new Error("Request failed");
}

async function postJson<T>(url: string, payload: unknown): Promise<T> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload ?? {})
  });
  const type = res.headers.get("content-type") ?? "";
  const body = (type.includes("application/json")
    ? await res.json().catch(() => null)
    : null) as { error?: string; detail?: string } | null;
  if (!res.ok) {
    throw new Error(body?.error ?? body?.detail ?? `Request failed (${res.status})`);
  }
  return body as T;
}

function verdictClasses(verdict?: string): string {
  switch ((verdict ?? "").toLowerCase()) {
    case "strong":
      return "bg-emerald-100 text-emerald-800";
    case "good":
      return "bg-teal-100 text-teal-800";
    case "maybe":
      return "bg-amber-100 text-amber-800";
    default:
      return "bg-slate-100 text-slate-600";
  }
}

function statusClasses(status?: string): string {
  switch ((status ?? "").toLowerCase()) {
    case "ready":
      return "bg-blue-100 text-blue-700";
    case "applied":
    case "sent":
      return "bg-emerald-100 text-emerald-800";
    case "failed":
      return "bg-red-100 text-red-700";
    default:
      return "bg-amber-100 text-amber-800";
  }
}

function Badge({ label, className }: { label: string; className: string }) {
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-bold capitalize ${className}`}>
      {label}
    </span>
  );
}

function skillList(value?: string): string[] {
  return (value ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

function SkillTags({ value }: { value?: string }) {
  const skills = skillList(value);
  if (skills.length === 0) return <span className="text-sm text-slate-500">none recorded</span>;
  return (
    <div className="flex flex-wrap gap-1.5">
      {skills.map((skill) => (
        <span key={skill} className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-600">
          {skill}
        </span>
      ))}
    </div>
  );
}

function StatTile({
  icon,
  value,
  label
}: {
  icon: React.ReactNode;
  value: string;
  label: string;
}) {
  return (
    <li className="jx-stat rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <span className="mb-3 grid h-9 w-9 place-items-center rounded-xl bg-indigo-50 text-indigo-600">{icon}</span>
      <span className="block text-2xl font-extrabold tracking-tight text-slate-900">{value}</span>
      <span className="mt-0.5 block text-xs font-semibold text-slate-500">{label}</span>
    </li>
  );
}

function StepCard({
  icon,
  title,
  children
}: {
  icon: React.ReactNode;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <li className="jx-step rounded-2xl border border-white/90 bg-white/80 p-4 shadow-sm">
      <span className="jx-step-icon mb-3 grid h-11 w-11 place-items-center rounded-xl bg-gradient-to-br from-indigo-600 to-teal-600 text-white shadow-lg">
        {icon}
      </span>
      <h3 className="text-base font-bold text-slate-900">{title}</h3>
      <p className="text-sm leading-relaxed text-slate-600">{children}</p>
    </li>
  );
}

function MatchTable({
  rows,
  visible,
  busy,
  onDraft,
  onDetail
}: {
  rows: Match[];
  visible: number;
  busy: string | null;
  onDraft: (uid: string) => void;
  onDetail: (uid: string) => void;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="text-left text-xs uppercase tracking-wide text-slate-500">
            <th className="px-5 py-3 font-semibold">Score</th>
            <th className="px-5 py-3 font-semibold">Role</th>
            <th className="px-5 py-3 font-semibold">Company</th>
            <th className="px-5 py-3 font-semibold">Location</th>
            <th className="px-5 py-3 font-semibold">Verdict</th>
            <th className="px-5 py-3 font-semibold">Posted</th>
            <th className="px-5 py-3 font-semibold">Deadline</th>
            <th className="px-5 py-3 font-semibold">Apply via</th>
            <th className="px-5 py-3 font-semibold">Actions</th>
          </tr>
        </thead>
        <tbody>
          {rows.slice(0, visible).map((m) => (
            <tr key={m.uid} className="border-t border-slate-100 transition hover:bg-slate-50">
              <td className="px-5 py-3">
                <span className="inline-flex min-w-11 items-center justify-center rounded-lg bg-indigo-50 px-2 py-1 font-bold text-indigo-600">
                  {Math.round(Number(m.score) || 0)}
                </span>
              </td>
              <td className="px-5 py-3 font-semibold text-slate-900">{m.title || "(no title)"}</td>
              <td className="px-5 py-3 text-slate-600">
                <span className="block">{m.company || "-"}</span>
                {matchSourceLabel(m) ? (
                  <span className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-semibold text-slate-400">
                    <GlobeIcon size={11} />
                    {matchSourceLabel(m)}
                  </span>
                ) : null}
              </td>
              <td className="px-5 py-3 text-slate-600">{m.location || "-"}</td>
              <td className="px-5 py-3">
                <Badge label={m.verdict || "unscored"} className={verdictClasses(m.verdict)} />
              </td>
              <td className="px-5 py-3 text-slate-600" title={m.posted_at || ""}>
                {ageLabel(m.posted_at)}
              </td>
              <td className="px-5 py-3 text-slate-600">
                {m.deadline ? shortDate(m.deadline) : "-"}
              </td>
              <td className="px-5 py-3 text-slate-600">
                {m.apply_email ? (
                  <span title={m.apply_email}>{m.apply_email}</span>
                ) : m.url ? (
                  <a
                    href={m.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-indigo-600 hover:underline"
                  >
                    Apply page <ExternalIcon size={14} />
                  </a>
                ) : (
                  m.apply_method || "-"
                )}
              </td>
              <td className="px-5 py-3">
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busy === `draft:${m.uid}`}
                    onClick={() => onDraft(m.uid)}
                    className="jx-btn-primary rounded-lg px-3 py-1.5 text-xs font-semibold disabled:opacity-50"
                  >
                    {busy === `draft:${m.uid}` ? "Drafting..." : "Draft"}
                  </button>
                  <button
                    type="button"
                    onClick={() => onDetail(m.uid)}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-indigo-500 hover:text-indigo-600"
                  >
                    Details
                  </button>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function MatchGroup({
  title,
  empty,
  rows,
  visible,
  busy,
  onDraft,
  onDetail
}: {
  title: string;
  empty: string;
  rows: Match[];
  visible: number;
  busy: string | null;
  onDraft: (uid: string) => void;
  onDetail: (uid: string) => void;
}) {
  return (
    <section className="border-b border-slate-200 last:border-b-0">
      <div className="flex items-center justify-between gap-3 bg-slate-50 px-5 py-2.5">
        <h4 className="text-sm font-bold text-slate-900">{title}</h4>
        <span className="text-xs font-semibold text-slate-500">{rows.length}</span>
      </div>
      {rows.length ? (
        <MatchTable rows={rows} visible={visible} busy={busy} onDraft={onDraft} onDetail={onDetail} />
      ) : (
        <p className="px-5 py-6 text-center text-sm text-slate-500">{empty}</p>
      )}
    </section>
  );
}

function SourcePanel({
  sources,
  groups,
  active,
  onSelect
}: {
  sources: SourceSummary[];
  groups: { name: string; label: string }[];
  active: string;
  onSelect: (name: string) => void;
}) {
  const visible = sources.filter((s) => s.raw_jobs > 0 || s.enabled);
  if (visible.length === 0) return null;
  const order = groups.length
    ? groups
    : [
        { name: "local", label: "Dhaka & Bangladesh" },
        { name: "international", label: "International remote" },
        { name: "ats", label: "Company ATS boards" },
        { name: "social", label: "Groups & alerts" },
        { name: "other", label: "Other" }
      ];
  const enabledCount = visible.filter((s) => s.enabled).length;

  return (
    <div id="sources" className="mt-6 rounded-3xl border border-slate-200 bg-white p-5 shadow-xl">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-lg font-bold text-slate-900">Where JobEXE Finds Jobs</h3>
          <p className="text-sm text-slate-500">
            One catalog feeds the pipeline and this page, so names and counts never drift apart.
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
            {enabledCount} enabled
          </span>
          <span className="h-1 w-1 rounded-full bg-slate-300" />
          <span>{visible.length} sources</span>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {order.map((group) => {
          const rows = visible.filter((s) => s.group === group.name);
          if (rows.length === 0) return null;
          return (
            <div key={group.name} className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3">
              <p className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">{group.label}</p>
              <ul className="space-y-1.5">
                {rows.map((s) => (
                  <li key={s.name}>
                    <button
                      type="button"
                      onClick={() => onSelect(active === s.name ? "" : s.name)}
                      aria-pressed={active === s.name}
                      title={s.note || s.label}
                      className={`flex w-full items-center gap-2 rounded-xl border px-2.5 py-1.5 text-left text-xs transition ${
                        active === s.name
                          ? "border-indigo-300 bg-white text-indigo-700 shadow-sm"
                          : "border-transparent bg-white/80 text-slate-600 hover:border-slate-200 hover:bg-white"
                      }`}
                    >
                      <span
                        className={`h-1.5 w-1.5 shrink-0 rounded-full ${s.enabled ? "bg-emerald-500" : "bg-slate-300"}`}
                      />
                      <span className="min-w-0 flex-1 leading-tight">
                        <span className="block truncate font-semibold">{s.label}</span>
                        <span className="block truncate text-[10px] font-medium text-slate-400">
                          {s.last_seen ? `last new ${dayLabel(s.last_seen)}` : "no new yet"}
                        </span>
                      </span>
                      <span className="shrink-0 tabular-nums text-slate-400">
                        {s.matches > 0 ? `${num(s.matches)} kept` : s.raw_jobs > 0 ? `${num(s.raw_jobs)} seen` : "new"}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>
      <p className="mt-3 text-xs text-slate-500">
        Pick a source to filter the matches above. A grey dot means the adapter is configured but switched off.
      </p>
    </div>
  );
}

const COMPANY_STATUS_LABELS: Record<string, string> = {
  hiring: "Verified hiring",
  careers_page: "Careers page (partial)",
  site_only: "Site only",
  blocked: "Blocked (partial)"
};

const COMPANY_STATUS_CLASSES: Record<string, string> = {
  hiring: "bg-emerald-50 text-emerald-700",
  careers_page: "bg-amber-50 text-amber-700",
  site_only: "bg-slate-100 text-slate-600",
  blocked: "bg-rose-50 text-rose-700"
};

const COMPANY_TIER_ORDER: Record<string, number> = {
  hiring: 0,
  careers_page: 1,
  site_only: 2,
  blocked: 3
};

const WAKE_TIMEOUT_MS = 180000;
const WAKE_POLL_MS = 2500;

function companyStatus(company: CompanySummary): string {
  return (company.status || (company.verified ? "hiring" : "site_only")).toLowerCase();
}

function companyBadge(company: CompanySummary): string {
  switch (companyStatus(company)) {
    case "hiring":
      return "verified";
    case "careers_page":
      return "partial \u00b7 careers";
    case "blocked":
      return "partial \u00b7 blocked";
    case "site_only":
      return "site only";
    default:
      return companyStatus(company) || "unverified";
  }
}

function CompaniesPanel({
  companies,
  areas = [],
  waking = false
}: {
  companies: CompanySummary[];
  areas?: string[];
  waking?: boolean;
}) {
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [areaFilter, setAreaFilter] = useState("");
  const [minOpenings, setMinOpenings] = useState("");
  const [minJobs, setMinJobs] = useState("");
  const [careersFilter, setCareersFilter] = useState("");
  const [socialFilter, setSocialFilter] = useState("");
  const [sortBy, setSortBy] = useState("tier");
  const [visible, setVisible] = useState(50);

  useEffect(() => {
    setVisible(50);
  }, [query, statusFilter, areaFilter, minOpenings, minJobs, careersFilter, socialFilter, sortBy]);

  const statusCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const company of companies) {
      const key = companyStatus(company);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return counts;
  }, [companies]);

  const areaCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const company of companies) {
      const area = (company.area ?? "").trim();
      if (area) counts.set(area, (counts.get(area) ?? 0) + 1);
    }
    return counts;
  }, [companies]);

  const companyAreas = useMemo(() => {
    const order = new Map(areas.map((area, index) => [area, index]));
    return [...areaCounts.entries()]
      .sort((a, b) => {
        const ai = order.get(a[0]) ?? 999;
        const bi = order.get(b[0]) ?? 999;
        return ai - bi || a[0].localeCompare(b[0]);
      })
      .map(([name, count]) => ({ name, count }));
  }, [areaCounts, areas]);

  const withArea = useMemo(
    () => companies.filter((company) => (company.area ?? "").trim()).length,
    [companies]
  );
  const withoutArea = companies.length - withArea;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const minimumOpenings = Number(minOpenings) || 0;
    const minimumJobs = Number(minJobs) || 0;
    return companies.filter((company) => {
      const status = companyStatus(company);
      if (statusFilter && status !== statusFilter) return false;
      const area = (company.area ?? "").trim();
      if (areaFilter === "__dhaka__") {
        if (!area) return false;
      } else if (areaFilter === "__none__") {
        if (area) return false;
      } else if (areaFilter && area !== areaFilter) {
        return false;
      }
      if (minimumOpenings && (company.openings ?? 0) < minimumOpenings) return false;
      if (minimumJobs && (company.jobs ?? 0) < minimumJobs) return false;
      if (careersFilter === "yes" && !company.careers) return false;
      if (careersFilter === "no" && company.careers) return false;
      const socialCount = Object.values(company.social ?? {}).filter(Boolean).length;
      if (socialFilter === "yes" && socialCount === 0) return false;
      if (socialFilter === "no" && socialCount > 0) return false;
      if (!q) return true;
      const social = Object.values(company.social ?? {}).join(" ");
      return [
        company.name,
        company.domain,
        company.website ?? "",
        company.careers,
        company.area ?? "",
        company.address ?? "",
        social
      ]
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [companies, query, statusFilter, areaFilter, minOpenings, minJobs, careersFilter, socialFilter]);

  const sorted = useMemo(() => {
    const rows = [...filtered];
    rows.sort((a, b) => {
      switch (sortBy) {
        case "openings":
          return (
            (b.openings ?? 0) - (a.openings ?? 0) ||
            (b.jobs ?? 0) - (a.jobs ?? 0) ||
            a.name.localeCompare(b.name)
          );
        case "jobs":
          return (
            (b.jobs ?? 0) - (a.jobs ?? 0) ||
            (b.openings ?? 0) - (a.openings ?? 0) ||
            a.name.localeCompare(b.name)
          );
        case "name":
          return a.name.localeCompare(b.name);
        case "area":
          return (
            (a.area ?? "zzzz").localeCompare(b.area ?? "zzzz") ||
            a.name.localeCompare(b.name)
          );
        default:
          return (
            (COMPANY_TIER_ORDER[companyStatus(a)] ?? 9) -
              (COMPANY_TIER_ORDER[companyStatus(b)] ?? 9) ||
            (b.openings ?? 0) - (a.openings ?? 0) ||
            (b.jobs ?? 0) - (a.jobs ?? 0) ||
            a.name.localeCompare(b.name)
          );
      }
    });
    return rows;
  }, [filtered, sortBy]);

  const shown = sorted.slice(0, visible);
  const remaining = Math.max(0, sorted.length - visible);

  const activeFilters = [
    query.trim(),
    statusFilter,
    areaFilter,
    minOpenings,
    minJobs,
    careersFilter,
    socialFilter
  ].filter(Boolean).length;

  const clearFilters = () => {
    setQuery("");
    setStatusFilter("");
    setAreaFilter("");
    setMinOpenings("");
    setMinJobs("");
    setCareersFilter("");
    setSocialFilter("");
    setSortBy("tier");
  };

  if (companies.length === 0) {
    return (
      <div id="companies" className="mt-6 rounded-3xl border border-slate-200 bg-white p-5 shadow-xl">
        <h3 className="text-lg font-bold text-slate-900">Bangladesh tech companies</h3>
        <p className="mt-2 text-sm text-slate-500">
          {waking
            ? "Waking the API server... the full company directory will appear automatically."
            : "Company directory is loading. If this stays empty, press Refresh data."}
        </p>
      </div>
    );
  }

  const withJobs = companies.filter((company) => company.jobs > 0).length;
  const totalJobs = companies.reduce((total, company) => total + (company.jobs ?? 0), 0);
  const totalOpenings = companies.reduce((total, company) => total + (company.openings ?? 0), 0);
  const hiringCount = statusCounts.get("hiring") ?? 0;
  const partialCount = companies.length - hiringCount;
  const checkedDates = Array.from(
    new Set(companies.map((company) => company.checked_at).filter(Boolean))
  ).join(", ");

  return (
    <div id="companies" className="mt-6 rounded-3xl border border-slate-200 bg-white p-5 shadow-xl">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h3 className="text-lg font-bold text-slate-900">Bangladesh tech companies</h3>
          <p className="text-sm text-slate-500">
            {num(companies.length)} companies &middot; {hiringCount} verified hiring &middot; {partialCount} partial /
            watchlist &middot; {num(totalOpenings)} live non-intern openings &middot; {withJobs} with pipeline jobs (
            {num(totalJobs)}) &middot; {withArea} with a Dhaka area
            {checkedDates ? ` \u00b7 checked ${checkedDates}` : ""} &middot; sites refresh every 7 days
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {remaining > 0 ? (
            <button
              type="button"
              onClick={() => setVisible((value) => value + 50)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-700 transition hover:border-indigo-400 hover:bg-indigo-100"
            >
              <ChevronIcon size={14} /> Show more (+50)
            </button>
          ) : null}
          {activeFilters > 0 ? (
            <button
              type="button"
              onClick={clearFilters}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-600 transition hover:border-indigo-400 hover:text-indigo-600"
            >
              Clear filters ({activeFilters})
            </button>
          ) : null}
        </div>
      </div>

      <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        <label className="flex flex-col gap-1 text-[11px] font-bold uppercase tracking-wide text-slate-400 sm:col-span-2">
          Search
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search company, domain, area or address"
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal normal-case tracking-normal text-slate-800"
            aria-label="Search companies"
          />
        </label>
        <label className="flex flex-col gap-1 text-[11px] font-bold uppercase tracking-wide text-slate-400">
          Verification tier
          <select
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal normal-case tracking-normal text-slate-800"
            aria-label="Filter companies by verification tier"
          >
            <option value="">All tiers ({companies.length})</option>
            <option value="hiring">Verified hiring ({hiringCount})</option>
            <option value="careers_page">
              Careers page - partial ({statusCounts.get("careers_page") ?? 0})
            </option>
            <option value="site_only">Site only ({statusCounts.get("site_only") ?? 0})</option>
            <option value="blocked">
              Blocked - partial ({statusCounts.get("blocked") ?? 0})
            </option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-[11px] font-bold uppercase tracking-wide text-slate-400">
          Dhaka area
          <select
            value={areaFilter}
            onChange={(event) => setAreaFilter(event.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal normal-case tracking-normal text-slate-800"
            aria-label="Filter companies by area"
          >
            <option value="">All areas ({companies.length})</option>
            <option value="__dhaka__">Dhaka (any area) ({withArea})</option>
            <option value="__none__">No area assigned ({withoutArea})</option>
            {companyAreas.map(({ name, count }) => (
              <option key={name} value={name}>
                {name} ({count})
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-[11px] font-bold uppercase tracking-wide text-slate-400">
          Min verified openings
          <select
            value={minOpenings}
            onChange={(event) => setMinOpenings(event.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal normal-case tracking-normal text-slate-800"
            aria-label="Filter companies by minimum verified openings"
          >
            <option value="">Any openings</option>
            <option value="1">1+ openings</option>
            <option value="2">2+ openings</option>
            <option value="3">3+ openings</option>
            <option value="5">5+ openings</option>
            <option value="10">10+ openings</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-[11px] font-bold uppercase tracking-wide text-slate-400">
          Pipeline jobs
          <select
            value={minJobs}
            onChange={(event) => setMinJobs(event.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal normal-case tracking-normal text-slate-800"
            aria-label="Filter companies by pipeline jobs"
          >
            <option value="">Any pipeline jobs</option>
            <option value="1">Has pipeline jobs ({withJobs})</option>
            <option value="2">2+ pipeline jobs</option>
            <option value="3">3+ pipeline jobs</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-[11px] font-bold uppercase tracking-wide text-slate-400">
          Careers page
          <select
            value={careersFilter}
            onChange={(event) => setCareersFilter(event.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal normal-case tracking-normal text-slate-800"
            aria-label="Filter companies by careers page availability"
          >
            <option value="">Any careers status</option>
            <option value="yes">Has careers page</option>
            <option value="no">No careers page</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-[11px] font-bold uppercase tracking-wide text-slate-400">
          Social links
          <select
            value={socialFilter}
            onChange={(event) => setSocialFilter(event.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal normal-case tracking-normal text-slate-800"
            aria-label="Filter companies by social links"
          >
            <option value="">Any social status</option>
            <option value="yes">Has social links</option>
            <option value="no">No social links</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-[11px] font-bold uppercase tracking-wide text-slate-400">
          Sort by
          <select
            value={sortBy}
            onChange={(event) => setSortBy(event.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal normal-case tracking-normal text-slate-800"
            aria-label="Sort companies"
          >
            <option value="tier">Evidence tier</option>
            <option value="openings">Verified openings (high to low)</option>
            <option value="jobs">Pipeline jobs (high to low)</option>
            <option value="name">Company name (A-Z)</option>
            <option value="area">Area (A-Z)</option>
          </select>
        </label>
      </div>

      <p className="mt-2 text-xs text-slate-500">
        Showing {num(shown.length)} of {num(sorted.length)} matching companies out of {num(companies.length)}.
        Only the verified hiring tier has confirmed live openings; partial and site-only entries are watchlist
        evidence, not fully verified.
      </p>
      <div className="mt-3 overflow-x-auto rounded-xl border border-slate-100">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-4 py-2 font-semibold">Company</th>
              <th className="px-4 py-2 font-semibold">Area</th>
              <th className="px-4 py-2 font-semibold">Verified openings</th>
              <th className="px-4 py-2 font-semibold">Pipeline jobs</th>
              <th className="px-4 py-2 font-semibold">Careers</th>
              <th className="px-4 py-2 font-semibold">Social</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((company) => {
              const social = company.social ?? {};
              const socialLinks = [
                { label: "LinkedIn", href: social.linkedin },
                { label: "Facebook", href: social.facebook },
                { label: "X", href: social.x }
              ].filter((link): link is { label: string; href: string } => Boolean(link.href));
              const websiteHref = company.website || (company.domain ? `https://${company.domain}` : "");
              const openings = company.openings ?? 0;
              const status = companyStatus(company);
              const statusLabel = COMPANY_STATUS_LABELS[status] ?? status;
              const badgeTitle = [
                statusLabel,
                company.audit_verdict ? `audit: ${company.audit_verdict}` : "",
                company.checked_at ? `checked ${company.checked_at}` : ""
              ]
                .filter(Boolean)
                .join(" \u00b7 ");
              return (
                <tr key={`${company.domain}-${company.name}`} className="jx-company-row border-t border-slate-100">
                  <td className="px-4 py-2">
                    <div className="font-semibold text-slate-800">
                      {company.name}
                      <span
                        className={`ml-2 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          COMPANY_STATUS_CLASSES[status] ?? "bg-slate-100 text-slate-600"
                        }`}
                        title={badgeTitle}
                      >
                        {companyBadge(company)}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500">
                      {websiteHref ? (
                        <a
                          href={websiteHref}
                          target="_blank"
                          rel="noreferrer"
                          className="hover:text-indigo-600"
                        >
                          {company.domain || websiteHref}
                        </a>
                      ) : (
                        "-"
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-2 text-slate-600">
                    <span className="block font-semibold text-slate-700">{company.area || "-"}</span>
                    {company.address ? (
                      <span
                        className="block max-w-48 truncate text-xs text-slate-400"
                        title={company.address}
                      >
                        {company.address}
                      </span>
                    ) : null}
                  </td>
                  <td className="px-4 py-2 tabular-nums">
                    <span className={openings > 0 ? "font-bold text-emerald-600" : "text-slate-400"}>
                      {openings}
                    </span>
                  </td>
                  <td className="px-4 py-2 tabular-nums">
                    <span className={company.jobs > 0 ? "font-semibold text-indigo-600" : "text-slate-400"}>
                      {company.jobs}
                    </span>
                  </td>
                  <td className="px-4 py-2">
                    {company.careers ? (
                      <a
                        href={company.careers}
                        target="_blank"
                        rel="noreferrer"
                        className="font-semibold text-indigo-600 hover:text-indigo-800"
                      >
                        open
                      </a>
                    ) : (
                      "-"
                    )}
                  </td>
                  <td className="px-4 py-2">
                    {socialLinks.length > 0 ? (
                      <span className="flex flex-wrap gap-2 text-xs font-semibold">
                        {socialLinks.map((link) => (
                          <a
                            key={link.label}
                            href={link.href}
                            target="_blank"
                            rel="noreferrer"
                            className="text-slate-500 hover:text-indigo-600"
                          >
                            {link.label}
                          </a>
                        ))}
                      </span>
                    ) : (
                      <span className="text-slate-400">-</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {sorted.length === 0 ? (
        <p className="mt-3 text-sm text-slate-500">
          No company matches these filters. Try clearing a filter or widening the area.
        </p>
      ) : null}
      {remaining > 0 ? (
        <div className="mt-4 flex flex-col items-center gap-1.5">
          <button
            type="button"
            onClick={() => setVisible((value) => value + 50)}
            className="jx-btn-primary inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold"
          >
            <ChevronIcon size={16} /> Show more ({num(remaining)} remaining)
          </button>
          <span className="text-xs text-slate-400">
            {num(shown.length)} of {num(sorted.length)} companies shown
          </span>
        </div>
      ) : null}
    </div>
  );
}

export default function Dashboard({ initialStats, initialCompanies, initialMatches, initialDrafts, initialError }: Props) {
  const [stats, setStats] = useState<Stats | null>(initialStats);
  const [matches, setMatches] = useState<Match[]>(initialMatches ?? []);
  const [drafts, setDrafts] = useState<Draft[]>(initialDrafts ?? []);
  const [companies, setCompanies] = useState<CompanySummary[]>(initialCompanies ?? []);
  const [error, setError] = useState<string | null>(initialError);
  const [loading, setLoading] = useState(false);
  const [wakeStartedAt, setWakeStartedAt] = useState<number | null>(null);
  const [waitSeconds, setWaitSeconds] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [modal, setModal] = useState<ModalState>(null);
  const waking = wakeStartedAt !== null;

  const [verdict, setVerdict] = useState("");
  const [onlyFit, setOnlyFit] = useState(true);
  const [minScore, setMinScore] = useState("");
  const [matchQuery, setMatchQuery] = useState("");
  const [sourceFilter, setSourceFilter] = useState("");
  const [areaFilter, setAreaFilter] = useState("");
  const [skillFilter, setSkillFilter] = useState<string[]>([]);
  const [visible, setVisible] = useState(50);
  const [draftStatus, setDraftStatus] = useState("");
  const [draftQuery, setDraftQuery] = useState("");

  const pushToast = useCallback((message: string, kind: ToastItem["kind"] = "info") => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, message, kind }]);
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 4600);
  }, []);

  useEffect(() => {
    if (wakeStartedAt === null) {
      setWaitSeconds(0);
      return;
    }
    const update = () => {
      setWaitSeconds(Math.max(0, Math.floor((Date.now() - wakeStartedAt) / 1000)));
    };
    update();
    const timer = window.setInterval(update, 500);
    return () => window.clearInterval(timer);
  }, [wakeStartedAt]);

  /**
   * Poll the Worker's lightweight /api/health probe until Render answers.
   * Returns false only after WAKE_TIMEOUT_MS (~3 minutes). While waiting the
   * dashboard shows a live timer and keeps polling; once awake the caller
   * loads all data automatically.
   */
  const waitForServer = useCallback(async (): Promise<boolean> => {
    const started = Date.now();
    const showTimer = window.setTimeout(() => setWakeStartedAt(started), 1200);
    try {
      while (Date.now() - started < WAKE_TIMEOUT_MS) {
        try {
          const res = await fetch("/api/health", { cache: "no-store" });
          if (res.ok) return true;
          const body = (await res.json().catch(() => null)) as { waking?: boolean } | null;
          if (body?.waking === false) return true;
          if (![502, 503, 504].includes(res.status)) return true;
        } catch {
          // Worker/network hiccup while Render boots; keep polling.
        }
        await new Promise((resolve) => window.setTimeout(resolve, WAKE_POLL_MS));
      }
      return false;
    } finally {
      window.clearTimeout(showTimer);
      setWakeStartedAt(null);
    }
  }, []);

  const refresh = useCallback(async (withStats = true) => {
    setLoading(true);
    setError(null);
    const ready = await waitForServer();
    if (!ready) {
      setError("The API server is still waking up. Press Refresh data to keep waiting.");
      setLoading(false);
      return;
    }
    const results = await Promise.allSettled([
      withStats ? getJson<Stats>("/api/stats") : Promise.resolve(null),
      getJson<Match[]>("/api/matches?limit=500"),
      getJson<Draft[]>("/api/drafts"),
      getJson<CompanySummary[]>("/api/companies")
    ]);
    const [s, m, d, c] = results;
    let succeeded = 0;
    if (s.status === "fulfilled" && s.value) {
      setStats(s.value);
      succeeded += 1;
    } else if (!withStats) {
      succeeded += 1;
    }
    if (m.status === "fulfilled") {
      setMatches(Array.isArray(m.value) ? m.value : []);
      succeeded += 1;
    }
    if (d.status === "fulfilled") {
      setDrafts(Array.isArray(d.value) ? d.value.slice().reverse() : []);
      succeeded += 1;
    }
    if (c.status === "fulfilled") {
      setCompanies(Array.isArray(c.value) ? c.value : []);
      succeeded += 1;
    }
    const failures = results.filter(
      (item): item is PromiseRejectedResult => item.status === "rejected"
    );
    if (failures.length === 0) {
      setError(null);
    } else if (succeeded === 0) {
      setError(failures[0].reason instanceof Error ? failures[0].reason.message : "Could not load data");
    } else {
      pushToast(
        failures[0].reason instanceof Error ? failures[0].reason.message : "Some data could not load",
        "error"
      );
    }
    setLoading(false);
  }, [pushToast, waitForServer]);

  useEffect(() => {
    // The server already rendered /stats when it was warm, so do not read it twice.
    void refresh(!initialStats);
  }, [refresh, initialStats]);

  useEffect(() => {
    setVisible(50);
  }, [verdict, minScore, matchQuery, onlyFit, sourceFilter, areaFilter, skillFilter]);

  const allSkills = useMemo(() => {
    const counts = new Map<string, number>();
    for (const match of matches) {
      for (const skill of skillList(match.matched_skills)) {
        counts.set(skill, (counts.get(skill) ?? 0) + 1);
      }
    }
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([name, count]) => ({ name, count }));
  }, [matches]);

  const toggleSkill = useCallback((skill: string) => {
    setSkillFilter((current) =>
      current.includes(skill) ? current.filter((value) => value !== skill) : [...current, skill]
    );
  }, []);

  const matchAreaOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const match of matches) {
      const area = (match.area ?? "").trim();
      if (area) counts.set(area, (counts.get(area) ?? 0) + 1);
    }
    const canonical = stats?.areas ?? [];
    const ordered = canonical.filter((area) => counts.has(area));
    const extras = [...counts.keys()]
      .filter((area) => !ordered.includes(area))
      .sort((a, b) => a.localeCompare(b));
    return [...ordered, ...extras].map((name) => ({ name, count: counts.get(name) ?? 0 }));
  }, [matches, stats?.areas]);

  const filteredMatches = useMemo(() => {
    const query = matchQuery.trim().toLowerCase();
    const min = Number(minScore) || 0;
    const wantedArea = areaFilter.toLowerCase();
    return matches.filter((m) => {
      if (!hasWantedTitle(m.title)) return false;
      if (onlyFit && !["strong", "good"].includes((m.verdict ?? "").toLowerCase())) return false;
      if (verdict && (m.verdict ?? "").toLowerCase() !== verdict) return false;
      if (sourceFilter && sourceBase(m) !== sourceFilter) return false;
      if (wantedArea) {
        const rowArea = (m.area ?? "").toLowerCase();
        const location = (m.location ?? "").toLowerCase();
        if (rowArea !== wantedArea && !location.includes(wantedArea)) return false;
      }
      if (Number(m.score) < min) return false;
      if (skillFilter.length > 0) {
        const have = new Set(skillList(m.matched_skills).map((s) => s.toLowerCase()));
        if (!skillFilter.every((skill) => have.has(skill.toLowerCase()))) return false;
      }
      if (!query) return true;
      const haystack = [m.title, m.company, m.matched_skills, m.apply_email, m.location, matchSourceLabel(m)]
        .join(" ")
        .toLowerCase();
      return haystack.includes(query);
    });
  }, [matches, matchQuery, verdict, minScore, onlyFit, sourceFilter, areaFilter, skillFilter]);

  const localMatches = useMemo(() => filteredMatches.filter(isLocalMatch), [filteredMatches]);
  const remoteMatches = useMemo(() => filteredMatches.filter((m) => !isLocalMatch(m)), [filteredMatches]);

  const filteredDrafts = useMemo(() => {
    const query = draftQuery.trim().toLowerCase();
    return drafts.filter((d) => {
      const status = (d.status ?? "").toLowerCase();
      if (draftStatus) {
        if (status !== draftStatus) return false;
      } else if (["skipped", "failed"].includes(status)) {
        // Old drafts for jobs the gates rejected stay in the sheet but out of view.
        return false;
      }
      if (!query) return true;
      const haystack = [d.company, d.title, d.to_email, d.subject].join(" ").toLowerCase();
      return haystack.includes(query);
    });
  }, [drafts, draftStatus, draftQuery]);

  const copyText = useCallback(
    async (value: string | undefined, label: string) => {
      if (!value) {
        pushToast("Nothing to copy.", "error");
        return;
      }
      try {
        await navigator.clipboard.writeText(value);
        pushToast(`${label} copied.`, "ok");
      } catch {
        pushToast("Copy failed.", "error");
      }
    },
    [pushToast]
  );

  const draftMatch = useCallback(
    async (uid: string) => {
      setBusy(`draft:${uid}`);
      try {
        await postJson("/api/draft", { uid, force: true });
        pushToast("Draft created. Check the Drafts section.", "ok");
        await refresh();
      } catch (err) {
        pushToast(err instanceof Error ? err.message : "Draft failed", "error");
      } finally {
        setBusy(null);
      }
    },
    [pushToast, refresh]
  );

  const runAction = useCallback(
    async (path: "/api/rescore", label: string, payload: unknown) => {
      if (!window.confirm(`${label} runs on the server and can take several minutes. Continue?`)) return;
      setBusy(label);
      try {
        const result = await postJson<{ notes?: string; new?: number; drafts?: number }>(path, payload);
        const detail =
          result?.notes ?? (result?.new != null ? `${result.new} new, ${result.drafts ?? 0} drafted` : "finished");
        pushToast(`${label} finished: ${detail}`, "ok");
        await refresh();
      } catch (err) {
        pushToast(err instanceof Error ? err.message : `${label} failed`, "error");
      } finally {
        setBusy(null);
      }
    },
    [pushToast, refresh]
  );

  const activeMatch = modal?.type === "match" ? matches.find((m) => m.uid === modal.id) : undefined;
  const activeDraft = modal?.type === "draft" ? drafts.find((d) => d.draft_id === modal.id) : undefined;
  const verdicts = stats?.verdicts ?? {};

  return (
    <div className="jx-app flex min-h-screen flex-col">
      <header className="sticky top-0 z-20 flex flex-wrap items-center gap-3 border-b border-slate-200 bg-white/85 px-5 py-3 backdrop-blur">
        <a href="#dashboard" className="flex items-center gap-2.5 font-extrabold tracking-tight text-slate-900">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-indigo-600 to-teal-600 text-white shadow-md">
            <LogoIcon size={20} />
          </span>
          JobEXE
        </a>
        <nav className="ml-2 hidden gap-1 md:flex">
          {[
            ["#dashboard", "Dashboard"],
            ["#how", "Matches"],
            ["#companies", "Companies"],
            ["#sources", "Sources"],
            ["#drafts", "Drafts"]
          ].map(([href, label]) => (
            <a
              key={href}
              href={href}
              className="rounded-full px-3 py-1.5 text-sm font-semibold text-slate-600 transition hover:bg-indigo-50 hover:text-indigo-600"
            >
              {label}
            </a>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <span
            className={`inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold ${
              error ? "text-red-600" : waking ? "text-amber-600" : "text-slate-600"
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                error
                  ? "bg-red-500"
                  : waking
                    ? "animate-pulse bg-amber-500"
                    : loading
                      ? "animate-pulse bg-indigo-500"
                      : "bg-emerald-500"
              }`}
            />
            {error
              ? "API error"
              : waking
                ? `Waking API... ${waitSeconds}s`
                : loading
                  ? "Loading..."
                  : "Connected"}
          </span>
          <button
            type="button"
            onClick={() => void refresh()}
            disabled={loading}
            aria-label="Refresh data"
            className="grid h-9 w-9 place-items-center rounded-xl border border-slate-200 bg-white text-slate-600 transition hover:border-indigo-500 hover:text-indigo-600 disabled:opacity-50"
          >
            <RefreshIcon size={18} />
          </button>
        </div>
      </header>

      {waking ? (
        <div className="flex items-center gap-3 border-b border-amber-200 bg-amber-50 px-5 py-3 text-sm font-semibold text-amber-800">
          <RefreshIcon size={18} className="animate-spin" />
          <span>
            Waking the API server. Render&apos;s free tier sleeps when idle, so this can take about 30&ndash;60
            seconds. Waiting {waitSeconds}s &mdash; results will load automatically as soon as it is on.
          </span>
        </div>
      ) : null}

      {error ? (
        <div className="flex items-center gap-3 border-b border-red-200 bg-red-50 px-5 py-3 text-sm font-semibold text-red-700">
          <AlertIcon size={18} />
          <span>{error}</span>
        </div>
      ) : null}

      <main className="flex-1">
        {/* 1st section: white */}
        <section id="dashboard" className="bg-white px-5 py-14">
          <div className="mx-auto grid max-w-6xl items-center gap-10 lg:grid-cols-[1.15fr_0.85fr]">
            <div>
              <p className="mb-3 inline-block rounded-full bg-indigo-50 px-3 py-1 text-xs font-bold uppercase tracking-wide text-indigo-600">
                Draft-only job pipeline
              </p>
              <h1 className="jx-h1 text-4xl font-extrabold tracking-tight text-slate-900 sm:text-5xl">JobEXE</h1>
              <h2 className="jx-h2 mt-2 text-2xl font-bold text-slate-900">What Is JobEXE</h2>
              <p className="mt-3 max-w-xl leading-relaxed text-slate-600">
                A zero-cost pipeline that discovers fresh postings, filters out noise, scores how well each one
                fits, and writes a ready-to-send draft. It never sends anything - you review and apply yourself.
              </p>
              <p className="mt-3 text-sm text-slate-500">
                The backend scans four times a day; this page only reads the result. <LastScan value={stats?.last_scan} />
              </p>
              <div className="mt-6 flex flex-wrap gap-3">
                <a href="#drafts" className="jx-btn-primary inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold">
                  <FileIcon size={18} />
                  Review drafts
                </a>
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => void refresh()}
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:border-indigo-500 hover:text-indigo-600 disabled:opacity-50"
                >
                  <RefreshIcon size={18} />
                  {waking ? `Waking API... ${waitSeconds}s` : loading ? "Refreshing..." : "Refresh data"}
                </button>
              </div>
            </div>

            <ul className="grid grid-cols-2 gap-3">
              <StatTile icon={<LayersIcon size={20} />} value={num(stats?.raw_jobs)} label="Raw jobs seen" />
              <StatTile
                icon={<GaugeIcon size={20} />}
                value={num((verdicts.strong ?? 0) + (verdicts.good ?? 0) + (verdicts.maybe ?? 0))}
                label="Shortlisted matches"
              />
              <StatTile icon={<StarIcon size={20} />} value={num(verdicts.strong)} label="Strong matches" />
              <StatTile icon={<FileIcon size={20} />} value={num(stats?.drafts_open ?? stats?.drafts)} label="Drafts ready" />
            </ul>
          </div>
        </section>

        {/* 2nd section: title-friendly gradient */}
        <section id="how" className="border-y border-indigo-100 bg-gradient-to-b from-indigo-50 to-teal-50 px-5 py-14">
          <div className="mx-auto max-w-6xl">
            <h2 className="jx-h2 text-2xl font-bold text-slate-900">How JobEXE Works</h2>
            <p className="mb-6 max-w-2xl leading-relaxed text-slate-600">
              Four steps run on a schedule. The last one is always yours.
            </p>
            <ol className="mb-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <StepCard icon={<SearchIcon size={22} />} title="Discover">
                Fresh postings from free boards, ATS pages and public job groups, four times a day.
              </StepCard>
              <StepCard icon={<GaugeIcon size={22} />} title="Filter & score">
                Banned sectors, old posts and duplicates are dropped. The rest get a fit score and verdict.
              </StepCard>
              <StepCard icon={<FileIcon size={22} />} title="Draft">
                Strong matches get a tailored cover letter and CV. You can also tick any match to draft it.
              </StepCard>
              <StepCard icon={<SendIcon size={22} />} title="You apply">
                Sending stays manual. Copy the draft, attach the CV, and submit it yourself.
              </StepCard>
            </ol>

            <div className="rounded-3xl border border-slate-200 bg-white shadow-xl">
              <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 p-5">
                <div>
                  <h3 className="text-lg font-bold text-slate-900">Best Matches to Draft</h3>
                  <p className="text-sm text-slate-500">
                    {filteredMatches.length} match{filteredMatches.length === 1 ? "" : "es"}
                    {stats ? ` of ${num(stats.matches)}` : ""}
                  </p>
                  <p className="text-xs text-slate-500">
                    Fresh (&le;7 days) and reachable from Bangladesh. Local jobs refresh 4x/day; postings older than 7
                    days are retired.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={verdict}
                    onChange={(event) => setVerdict(event.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                    aria-label="Filter by verdict"
                  >
                    <option value="">All verdicts</option>
                    <option value="strong">Strong</option>
                    <option value="good">Good</option>
                    <option value="maybe">Maybe</option>
                    <option value="skip">Skip</option>
                  </select>
                  <select
                    value={sourceFilter}
                    onChange={(event) => setSourceFilter(event.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                    aria-label="Filter by source"
                  >
                    <option value="">All sources</option>
                    {(stats?.sources ?? [])
                      .filter((s) => s.matches > 0)
                      .map((s) => (
                        <option key={s.name} value={s.name}>
                          {s.label} ({s.matches})
                        </option>
                      ))}
                  </select>
                  <select
                    value={areaFilter}
                    onChange={(event) => setAreaFilter(event.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                    aria-label="Filter by Dhaka area"
                  >
                    <option value="">All areas</option>
                    {matchAreaOptions.map(({ name, count }) => (
                      <option key={name} value={name}>
                        {name} ({count})
                      </option>
                    ))}
                  </select>
                  <details className="relative [&>summary::-webkit-details-marker]:hidden">
                    <summary className="cursor-pointer list-none rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
                      Skills{skillFilter.length ? ` (${skillFilter.length})` : ""}
                    </summary>
                    <div className="absolute right-0 z-30 mt-2 max-h-72 w-64 overflow-auto rounded-xl border border-slate-200 bg-white p-3 shadow-2xl">
                      <p className="mb-2 text-xs text-slate-500">
                        Jobs must have every selected skill.
                      </p>
                      {allSkills.length === 0 ? (
                        <p className="text-sm text-slate-500">No skills recorded yet.</p>
                      ) : (
                        allSkills.slice(0, 60).map(({ name, count }) => (
                          <label
                            key={name}
                            className="flex cursor-pointer items-center gap-2 rounded px-1 py-1 text-sm hover:bg-slate-50"
                          >
                            <input
                              type="checkbox"
                              checked={skillFilter.includes(name)}
                              onChange={() => toggleSkill(name)}
                              className="h-4 w-4 accent-indigo-600"
                            />
                            <span className="flex-1 truncate text-slate-700">{name}</span>
                            <span className="text-xs text-slate-400">{count}</span>
                          </label>
                        ))
                      )}
                      {skillFilter.length > 0 ? (
                        <button
                          type="button"
                          onClick={() => setSkillFilter([])}
                          className="mt-2 w-full rounded-lg border border-slate-200 px-2 py-1 text-xs font-semibold text-slate-600 transition hover:border-indigo-400 hover:text-indigo-600"
                        >
                          Clear skills
                        </button>
                      ) : null}
                    </div>
                  </details>
                  {skillFilter.map((skill) => (
                    <button
                      key={skill}
                      type="button"
                      onClick={() => toggleSkill(skill)}
                      className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100"
                      aria-label={`Remove ${skill} filter`}
                    >
                      {skill} <span aria-hidden="true">&times;</span>
                    </button>
                  ))}
                  <label className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700">
                    <input
                      type="checkbox"
                      checked={onlyFit}
                      onChange={(event) => setOnlyFit(event.target.checked)}
                      className="h-4 w-4 accent-indigo-600"
                    />
                    Strong &amp; good only
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step={5}
                    value={minScore}
                    onChange={(event) => setMinScore(event.target.value)}
                    placeholder="Min score"
                    className="w-28 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                    aria-label="Minimum score"
                  />
                  <input
                    type="search"
                    value={matchQuery}
                    onChange={(event) => setMatchQuery(event.target.value)}
                    placeholder="Search title, company or skill"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm sm:w-64"
                    aria-label="Search matches"
                  />
                  <button
                    type="button"
                    disabled={busy === "Rescore"}
                    onClick={() => void runAction("/api/rescore", "Rescore", { limit: 40 })}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 transition hover:border-indigo-500 hover:text-indigo-600 disabled:opacity-50"
                  >
                    {busy === "Rescore" ? "Running..." : "Rescore"}
                  </button>
                </div>
              </div>

              <MatchGroup
                title="Dhaka & Bangladesh (local)"
                empty={waking ? "Waking the API server... matches will appear automatically." : "No local matches under these filters."}
                rows={localMatches}
                visible={visible}
                busy={busy}
                onDraft={(uid) => void draftMatch(uid)}
                onDetail={(uid) => setModal({ type: "match", id: uid })}
              />
              <MatchGroup
                title="International remote (open to Bangladesh / worldwide)"
                empty={waking ? "Waking the API server... matches will appear automatically." : "No remote matches under these filters."}
                rows={remoteMatches}
                visible={visible}
                busy={busy}
                onDraft={(uid) => void draftMatch(uid)}
                onDetail={(uid) => setModal({ type: "match", id: uid })}
              />

              {filteredMatches.length > visible ? (
                <div className="flex justify-center p-4">
                  <button
                    type="button"
                    onClick={() => setVisible((v) => v + 50)}
                    className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 transition hover:border-indigo-500 hover:text-indigo-600"
                  >
                    <ChevronIcon size={16} /> Load more
                  </button>
                </div>
              ) : null}
            </div>

            <SourcePanel
              sources={stats?.sources ?? []}
              groups={stats?.source_groups ?? []}
              active={sourceFilter}
              onSelect={setSourceFilter}
            />

            <CompaniesPanel companies={companies} areas={stats?.areas ?? []} waking={waking} />
          </div>
        </section>

        {/* 3rd section: white */}
        <section id="drafts" className="bg-white px-5 py-14">
          <div className="mx-auto max-w-6xl">
            <h2 className="jx-h2 text-2xl font-bold text-slate-900">How JobEXE Drafts Improve Your Applications</h2>
            <p className="mb-6 max-w-2xl leading-relaxed text-slate-600">
              Every draft uses only the facts in your profile, names the role and company, and keeps the wording the
              ad asked for. Download the CV, copy the text, then send it.
            </p>

            <div className="mb-5 flex flex-wrap items-center gap-3">
              <select
                value={draftStatus}
                onChange={(event) => setDraftStatus(event.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                aria-label="Filter drafts by status"
              >
                <option value="">All statuses</option>
                <option value="draft">Draft</option>
                <option value="ready">Ready</option>
                <option value="applied">Applied</option>
                <option value="sent">Sent</option>
                <option value="skipped">Skipped</option>
                <option value="failed">Failed</option>
              </select>
              <input
                type="search"
                value={draftQuery}
                onChange={(event) => setDraftQuery(event.target.value)}
                placeholder="Search company, role or recipient"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm sm:w-72"
                aria-label="Search drafts"
              />
              <span className="text-sm text-slate-500">
                {filteredDrafts.length} draft{filteredDrafts.length === 1 ? "" : "s"}
              </span>
            </div>

            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {filteredDrafts.map((d) => (
                <li key={d.draft_id} className="jx-draft rounded-2xl border border-slate-200 bg-white p-4">
                  <div className="mb-2 flex items-start justify-between gap-3">
                    <div>
                      <p className="font-semibold text-slate-900">{d.title || "(no title)"}</p>
                      <p className="text-sm text-slate-600">{d.company || "-"}</p>
                    </div>
                    <Badge label={d.status || "draft"} className={statusClasses(d.status)} />
                  </div>
                  <div className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
                    <span>Score {Math.round(Number(d.score) || 0)}</span>
                    <span className="inline-flex items-center gap-1">
                      <ClockIcon size={13} /> {shortDate(d.created_at)}
                    </span>
                    {d.to_email ? <span>To: {d.to_email}</span> : null}
                  </div>
                  {d.subject ? <p className="mb-3 line-clamp-2 text-sm text-slate-600">{d.subject}</p> : null}
                  <div className="flex flex-wrap gap-2">
                    <a
                      href={`/api/cv/${encodeURIComponent(d.draft_id)}`}
                      className="jx-btn-primary inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold"
                    >
                      <DownloadIcon size={14} /> CV
                    </a>
                    <button
                      type="button"
                      onClick={() => void copyText(d.subject, "Subject")}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-indigo-500 hover:text-indigo-600"
                    >
                      <CopyIcon size={14} /> Subject
                    </button>
                    <button
                      type="button"
                      onClick={() => void copyText(d.to_email, "Recipient")}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-indigo-500 hover:text-indigo-600"
                    >
                      <CopyIcon size={14} /> Recipient
                    </button>
                    <button
                      type="button"
                      onClick={() => setModal({ type: "draft", id: d.draft_id })}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-indigo-500 hover:text-indigo-600"
                    >
                      Details
                    </button>
                  </div>
                </li>
              ))}
            </ul>

            {filteredDrafts.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-slate-300 px-5 py-8 text-center text-sm text-slate-500">
                {waking
                  ? "Waking the API server... drafts will appear automatically."
                  : "No drafts yet. Strong matches are drafted automatically; you can also draft any match above."}
              </p>
            ) : null}
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 bg-gradient-to-b from-white to-indigo-50 px-5 py-6">
        <div className="mx-auto flex max-w-6xl flex-wrap justify-between gap-3 text-sm text-slate-600">
          <p>JobEXE keeps sending manual. Drafts live in your Google Sheet; this page is only a viewer.</p>
          <p className="text-slate-500">Token stays on the server. Nothing is sent from here.</p>
        </div>
      </footer>

      {/* Detail modal */}
      {modal && (activeMatch || activeDraft) ? (
        <div className="fixed inset-0 z-50 grid place-items-center p-4">
          <button
            type="button"
            aria-label="Close details"
            onClick={() => setModal(null)}
            className="absolute inset-0 bg-slate-900/45 backdrop-blur-sm"
          />
          <div className="relative max-h-[88vh] w-full max-w-2xl overflow-y-auto rounded-3xl border border-slate-200 bg-white p-5 shadow-2xl">
            <div className="mb-4 flex items-start justify-between gap-4">
              <h3 className="text-lg font-bold text-slate-900">
                {modal.type === "match" ? activeMatch?.title || "Match details" : activeDraft?.title || "Draft details"}
              </h3>
              <button
                type="button"
                onClick={() => setModal(null)}
                aria-label="Close"
                className="grid h-9 w-9 place-items-center rounded-xl border border-slate-200 text-slate-600 transition hover:border-indigo-500 hover:text-indigo-600"
              >
                <CloseIcon size={18} />
              </button>
            </div>

            {activeMatch ? (
              <div className="space-y-4">
                <dl className="grid grid-cols-2 gap-3 text-sm">
                  <div>
                    <dt className="text-xs uppercase tracking-wide text-slate-500">Score</dt>
                    <dd className="font-semibold text-slate-900">{Math.round(Number(activeMatch.score) || 0)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs uppercase tracking-wide text-slate-500">Verdict</dt>
                    <dd className="font-semibold capitalize text-slate-900">{activeMatch.verdict || "-"}</dd>
                  </div>
                  <div>
                    <dt className="text-xs uppercase tracking-wide text-slate-500">Seniority</dt>
                    <dd className="text-slate-900">{activeMatch.seniority || "-"}</dd>
                  </div>
                  <div>
                    <dt className="text-xs uppercase tracking-wide text-slate-500">Apply via</dt>
                    <dd className="break-words text-slate-900">{activeMatch.apply_email || activeMatch.apply_method || "-"}</dd>
                  </div>
                  <div>
                    <dt className="text-xs uppercase tracking-wide text-slate-500">Deadline</dt>
                    <dd className="text-slate-900">{activeMatch.deadline ? shortDate(activeMatch.deadline) : "-"}</dd>
                  </div>
                  <div>
                    <dt className="text-xs uppercase tracking-wide text-slate-500">Source</dt>
                    <dd className="text-slate-900">{matchSourceLabel(activeMatch) || "-"}</dd>
                  </div>
                  <div>
                    <dt className="text-xs uppercase tracking-wide text-slate-500">Verified</dt>
                    <dd className="text-slate-900">
                      {activeMatch.link_status === "live"
                        ? "apply link live"
                        : activeMatch.link_status === "dead"
                          ? "apply link is gone"
                          : activeMatch.link_status === "error"
                            ? "could not check the link"
                            : "not checked"}
                      {activeMatch.eligibility === "gaps" ? " - gaps in requirements" : ""}
                      {activeMatch.eligibility === "ineligible" ? " - not eligible" : ""}
                    </dd>
                  </div>
                </dl>
                {activeMatch.requirement_notes ? (
                  <div>
                    <h4 className="mb-1 text-sm font-bold text-slate-900">What the ad asks</h4>
                    <p className="text-sm leading-relaxed text-slate-600">{activeMatch.requirement_notes}</p>
                  </div>
                ) : null}
                <div>
                  <h4 className="mb-1 text-sm font-bold text-slate-900">Matched skills</h4>
                  <SkillTags value={activeMatch.matched_skills} />
                </div>
                <div>
                  <h4 className="mb-1 text-sm font-bold text-slate-900">Missing skills</h4>
                  <SkillTags value={activeMatch.missing_skills} />
                </div>
                {activeMatch.reason ? (
                  <div>
                    <h4 className="mb-1 text-sm font-bold text-slate-900">Why this score</h4>
                    <p className="text-sm leading-relaxed text-slate-600">{activeMatch.reason}</p>
                  </div>
                ) : null}
                {activeMatch.red_flags ? (
                  <div>
                    <h4 className="mb-1 text-sm font-bold text-slate-900">Red flags</h4>
                    <p className="text-sm leading-relaxed text-slate-600">{activeMatch.red_flags}</p>
                  </div>
                ) : null}
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busy === `draft:${activeMatch.uid}`}
                    onClick={() => void draftMatch(activeMatch.uid)}
                    className="jx-btn-primary rounded-lg px-3 py-2 text-sm font-semibold disabled:opacity-50"
                  >
                    {busy === `draft:${activeMatch.uid}` ? "Drafting..." : "Draft this job"}
                  </button>
                  {activeMatch.url ? (
                    <a
                      href={activeMatch.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 transition hover:border-indigo-500 hover:text-indigo-600"
                    >
                      Open posting <ExternalIcon size={15} />
                    </a>
                  ) : null}
                </div>
              </div>
            ) : null}

            {activeDraft ? (
              <div className="space-y-4">
                <dl className="grid grid-cols-2 gap-3 text-sm">
                  <div>
                    <dt className="text-xs uppercase tracking-wide text-slate-500">Status</dt>
                    <dd className="font-semibold capitalize text-slate-900">{activeDraft.status || "-"}</dd>
                  </div>
                  <div>
                    <dt className="text-xs uppercase tracking-wide text-slate-500">Score</dt>
                    <dd className="font-semibold text-slate-900">{Math.round(Number(activeDraft.score) || 0)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs uppercase tracking-wide text-slate-500">Recipient</dt>
                    <dd className="break-words text-slate-900">{activeDraft.to_email || "-"}</dd>
                  </div>
                  <div>
                    <dt className="text-xs uppercase tracking-wide text-slate-500">Created</dt>
                    <dd className="text-slate-900">{shortDate(activeDraft.created_at)}</dd>
                  </div>
                </dl>
                <div>
                  <h4 className="mb-1 text-sm font-bold text-slate-900">Subject</h4>
                  <p className="text-sm text-slate-700">{activeDraft.subject || "-"}</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => void copyText(activeDraft.subject, "Subject")}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-indigo-500 hover:text-indigo-600"
                    >
                      <CopyIcon size={14} /> Subject
                    </button>
                    <button
                      type="button"
                      onClick={() => void copyText(activeDraft.body, "Draft body")}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-indigo-500 hover:text-indigo-600"
                    >
                      <CopyIcon size={14} /> Full draft
                    </button>
                    <a
                      href={`/api/cv/${encodeURIComponent(activeDraft.draft_id)}`}
                      className="jx-btn-primary inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold"
                    >
                      <DownloadIcon size={14} /> Download CV
                    </a>
                  </div>
                </div>
                <div>
                  <h4 className="mb-1 text-sm font-bold text-slate-900">Cover letter</h4>
                  <pre className="max-h-80 overflow-y-auto whitespace-pre-wrap rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm leading-relaxed text-slate-800">
                    {activeDraft.body || ""}
                  </pre>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}

      {/* Toasts */}
      <div className="fixed bottom-4 right-4 z-[60] flex max-w-sm flex-col gap-2">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`jx-toast rounded-xl px-3.5 py-2.5 text-sm font-semibold text-white shadow-lg ${
              toast.kind === "error" ? "bg-red-600" : toast.kind === "ok" ? "bg-emerald-600" : "bg-slate-900"
            }`}
          >
            {toast.message}
          </div>
        ))}
      </div>
    </div>
  );
}
