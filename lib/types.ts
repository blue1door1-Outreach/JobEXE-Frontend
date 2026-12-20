export type Verdict = "strong" | "good" | "maybe" | "skip";

export interface Match {
  uid: string;
  scored_at?: string;
  score?: number | string;
  base_score?: number | string;
  llm_score?: number | string;
  reason?: string;
  matched_skills?: string;
  missing_skills?: string;
  seniority?: string;
  apply_method?: string;
  apply_email?: string;
  red_flags?: string;
  title?: string;
  company?: string;
  source?: string;
  source_name?: string;
  source_label?: string;
  url?: string;
  verdict?: string;
  draft_it?: string;
  location?: string;
  area?: string;
  remote?: string;
  posted_at?: string;
  work_mode?: string;
  deadline?: string;
  eligibility?: string;
  requirement_notes?: string;
  link_status?: string;
}

export interface Draft {
  draft_id: string;
  created_at?: string;
  uid?: string;
  title?: string;
  company?: string;
  to_email?: string;
  to_name?: string;
  subject?: string;
  body?: string;
  score?: number | string;
  status?: string;
  cv_file?: string;
  error?: string;
}

export interface Stats {
  raw_jobs: number;
  matches: number;
  drafts: number;
  drafts_open: number;
  last_scan?: string;
  areas?: string[];
  verdicts: Partial<Record<Verdict, number>>;
  sources?: SourceSummary[];
  source_groups?: SourceGroup[];
}

export interface SourceSummary {
  name: string;
  label: string;
  group: string;
  home?: string;
  note?: string;
  enabled: boolean;
  raw_jobs: number;
  matches: number;
  shortlisted: number;
  last_seen?: string;
}

export interface CompanySocial {
  linkedin?: string;
  facebook?: string;
  x?: string;
}

export interface CompanySummary {
  name: string;
  domain: string;
  website?: string;
  careers: string;
  social?: CompanySocial;
  area?: string;
  address?: string;
  openings?: number;
  status?: string;
  verification?: string;
  audit_verdict?: string;
  checked_at?: string;
  verified: boolean;
  jobs: number;
}

export interface SourceGroup {
  name: string;
  label: string;
}

export interface RunResult {
  new?: number;
  matched?: number;
  drafts?: number;
  notes?: string;
}
