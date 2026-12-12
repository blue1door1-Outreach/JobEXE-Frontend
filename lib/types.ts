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
  url?: string;
  verdict?: string;
  draft_it?: string;
  location?: string;
  remote?: string;
  posted_at?: string;
  work_mode?: string;
  deadline?: string;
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
  verdicts: Partial<Record<Verdict, number>>;
}

export interface RunResult {
  new?: number;
  matched?: number;
  drafts?: number;
  notes?: string;
}
