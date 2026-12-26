import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  ChangeEvent,
  FormEvent,
  KeyboardEvent as ReactKeyboardEvent,
  MouseEvent as ReactMouseEvent,
  ReactNode,
} from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUpRight,
  Briefcase,
  CalendarDays,
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  FileText,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  Mail,
  MapPin,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  Trash2,
  Trophy,
  Upload,
  X,
} from "lucide-react";

type ApplicationStatus = "saved" | "applied" | "interview" | "offer" | "rejected" | "withdrawn";
type Priority = "low" | "medium" | "high";

type Application = {
  id: number;
  company: string;
  role: string;
  job_url: string;
  location: string;
  source: string;
  status: ApplicationStatus;
  priority: Priority;
  applied_date: string;
  next_step_date: string;
  resume_project_id: string;
  resume_label: string;
  notes: string;
  created_at: string;
  updated_at: string;
};

type ApplicationForm = Omit<Application, "id" | "created_at" | "updated_at">;
type OverleafStatus = {
  configured: boolean;
  logged_in: boolean;
  message: string;
  login_running?: boolean;
  browser_launch_supported?: boolean;
  remote_login_supported?: boolean;
  remote_login_active?: boolean;
  remote_login_window?: boolean;
  login_log?: string;
};
type RemoteBrowserSnapshot = {
  connected: boolean;
  image?: string;
  url?: string;
  message?: string;
};
type RemoteActionPayload = {
  type: string;
  x?: number;
  y?: number;
  text?: string;
  key?: string;
  dy?: number;
  capture?: boolean;
};

const REMOTE_BROWSER_KEYS = new Set([
  "Enter",
  "Tab",
  "Backspace",
  "Delete",
  "Escape",
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "Home",
  "End",
  "PageUp",
  "PageDown",
]);
type OverleafProject = { project_id: string; name: string };
type SecurityStatus = { session_secret_configured: boolean; env_file_writable: boolean };
type Toast = { tone: "success" | "error"; text: string };

const STATUS_ORDER: ApplicationStatus[] = ["saved", "applied", "interview", "offer", "rejected", "withdrawn"];

const STATUS_META: Record<ApplicationStatus, { label: string; pill: string; dot: string }> = {
  saved: { label: "Saved", pill: "border-white/10 bg-white/[.05] text-white/65", dot: "bg-white/40" },
  applied: { label: "Applied", pill: "border-sky-300/20 bg-sky-400/10 text-sky-200", dot: "bg-sky-300" },
  interview: { label: "Interviewing", pill: "border-amber-300/20 bg-amber-400/10 text-amber-200", dot: "bg-amber-300" },
  offer: { label: "Offer", pill: "border-emerald-300/20 bg-emerald-400/10 text-emerald-200", dot: "bg-emerald-300" },
  rejected: { label: "Rejected", pill: "border-rose-300/20 bg-rose-400/10 text-rose-200", dot: "bg-rose-300" },
  withdrawn: { label: "Withdrawn", pill: "border-white/10 bg-white/[.03] text-white/40", dot: "bg-white/25" },
};

const PRIORITY_META: Record<Priority, { label: string; badge: string }> = {
  low: { label: "Low priority", badge: "text-white/35" },
  medium: { label: "Medium priority", badge: "text-[#a0cfff]/70" },
  high: { label: "High priority", badge: "text-amber-200" },
};

const FIELD_CLASS =
  "w-full rounded-xl border border-white/10 bg-white/[.04] px-3.5 py-2.5 text-sm text-text-primary outline-none transition placeholder:text-white/25 focus:border-[#89aacc]/60 focus:bg-white/[.06]";
const LABEL_CLASS = "mb-2 block text-[10px] uppercase tracking-[.18em] text-muted";
const WINDOWS_LOGIN_CMD = "overleaf-resume-master\\.venv\\Scripts\\python.exe overleaf-resume-master\\scripts\\overleaf_login.py";

function todayISO(): string {
  const now = new Date();
  const offset = now.getTimezoneOffset() * 60000;
  return new Date(now.getTime() - offset).toISOString().slice(0, 10);
}

function emptyForm(): ApplicationForm {
  return {
    company: "",
    role: "",
    job_url: "",
    location: "",
    source: "",
    status: "saved",
    priority: "medium",
    applied_date: "",
    next_step_date: "",
    resume_project_id: "",
    resume_label: "",
    notes: "",
  };
}

function errMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return "Something went wrong. Please try again.";
}

async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(path, {
    credentials: "include",
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(options.headers ?? {}),
    },
  });
  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  if (!res.ok) {
    const payload = data as { detail?: unknown } | null;
    let detail = `Request failed (${res.status}).`;
    if (typeof payload?.detail === "string") detail = payload.detail;
    else if (Array.isArray(payload?.detail)) {
      detail = payload.detail
        .map((item) => (typeof item === "object" && item && "msg" in item ? String((item as { msg: unknown }).msg) : String(item)))
        .join(", ");
    }
    throw new Error(detail);
  }
  return data as T;
}

function formatDate(value: string): string {
  if (!value) return "";
  const date = new Date(value.length <= 10 ? `${value}T00:00:00` : value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

function exportCsv(applications: Application[]) {
  const headers = [
    "Company", "Role", "Status", "Priority", "Location", "Source", "Job URL",
    "Applied date", "Next step date", "Resume", "Notes",
  ];
  const rows = applications.map((app) => [
    app.company, app.role, STATUS_META[app.status]?.label ?? app.status, app.priority,
    app.location, app.source, app.job_url, app.applied_date, app.next_step_date,
    app.resume_label, app.notes,
  ]);
  const csv = [headers, ...rows]
    .map((row) => row.map((cell) => `"${String(cell ?? "").replace(/"/g, '""')}"`).join(","))
    .join("\r\n");
  const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `dhruv-job-applications-${todayISO()}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

// ─── Login ───────────────────────────────────────────────────────────────────

function LoginScreen({ onSuccess }: { onSuccess: (email: string) => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!email.trim() || !password) {
      setError("Enter your email and password to continue.");
      return;
    }
    setSubmitting(true);
    setError("");
    try {
      const data = await apiRequest<{ authenticated: boolean; email: string }>("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ email: email.trim(), password }),
      });
      onSuccess(data.email);
    } catch (err) {
      setError(errMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-bg px-5 py-12 text-text-primary">
      <div className="accent-gradient pointer-events-none absolute -left-40 -top-40 h-[28rem] w-[28rem] rounded-full opacity-25 blur-[150px]" />
      <div className="accent-gradient pointer-events-none absolute -bottom-48 -right-32 h-[30rem] w-[30rem] rounded-full opacity-10 blur-[160px]" />
      <div className="noise pointer-events-none absolute inset-0" />

      <div className="relative w-full max-w-md">
        <a href="/" className="mb-7 inline-flex items-center gap-2 text-xs text-white/45 transition hover:text-white">
          <ArrowLeft className="h-3.5 w-3.5" /> Back to portfolio
        </a>

        <div className="rounded-[28px] border border-white/10 bg-surface/70 p-7 shadow-[0_32px_90px_rgba(0,0,0,.6)] backdrop-blur-xl md:p-9">
          <div className="mb-8 flex items-center gap-3">
            <span className="grid h-11 w-11 place-items-center rounded-full accent-gradient text-bg">
              <span className="font-display text-base italic leading-none">DG</span>
            </span>
            <div>
              <p className="text-[10px] uppercase tracking-[.28em] text-muted">Private admin</p>
              <p className="mt-0.5 text-xs text-white/60">Dhruv Goel · Portfolio</p>
            </div>
          </div>

          <h1 className="mb-3 text-4xl font-light tracking-[-.04em] md:text-5xl">
            Welcome <span className="font-display italic">back.</span>
          </h1>
          <p className="mb-8 text-sm leading-6 text-muted">
            Sign in to manage your job applications and linked resume versions.
          </p>

          <form onSubmit={submit} className="space-y-4" noValidate>
            <div>
              <label htmlFor="admin-email" className={LABEL_CLASS}>Email or username</label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-white/30" />
                <input
                  id="admin-email"
                  type="text"
                  autoComplete="username"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className={`${FIELD_CLASS} pl-10`}
                  disabled={submitting}
                />
              </div>
            </div>

            <div>
              <label htmlFor="admin-password" className={LABEL_CLASS}>Password</label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-white/30" />
                <input
                  id="admin-password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••••"
                  className={`${FIELD_CLASS} pl-10 pr-11`}
                  disabled={submitting}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="absolute right-3 top-1/2 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-lg text-white/35 transition hover:bg-white/5 hover:text-white"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {error && (
              <div className="flex items-start gap-2.5 rounded-xl border border-rose-400/20 bg-rose-400/10 px-3.5 py-3 text-xs leading-5 text-rose-200">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting || !email.trim() || !password}
              className="accent-gradient mt-2 inline-flex w-full items-center justify-center gap-2 rounded-full px-6 py-3.5 text-sm font-medium text-bg transition duration-300 hover:scale-[1.02] disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:scale-100"
            >
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
              {submitting ? "Signing in…" : "Sign in"}
            </button>
          </form>

          <div className="mt-7 flex items-center justify-center gap-2 border-t border-white/10 pt-5 text-[10px] uppercase tracking-[.18em] text-white/30">
            <Lock className="h-3 w-3" /> Session expires after 7 days
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Application form modal ──────────────────────────────────────────────────

function ApplicationModal({
  application,
  projects,
  presetProjectId,
  onClose,
  onSaved,
}: {
  application: Application | null;
  projects: OverleafProject[];
  presetProjectId?: string;
  onClose: () => void;
  onSaved: (saved: Application, isNew: boolean) => void;
}) {
  const presetProject = projects.find((p) => p.project_id === presetProjectId);
  const [form, setForm] = useState<ApplicationForm>(() => {
    if (application) {
      const { id: _id, created_at: _createdAt, updated_at: _updatedAt, ...rest } = application;
      return rest;
    }
    const base = emptyForm();
    if (presetProject) {
      return { ...base, resume_project_id: presetProject.project_id, resume_label: presetProject.name };
    }
    return base;
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [onClose]);

  const set = <K extends keyof ApplicationForm>(key: K, value: ApplicationForm[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const selectProject = (projectId: string) => {
    const project = projects.find((p) => p.project_id === projectId);
    setForm((prev) => ({
      ...prev,
      resume_project_id: project ? project.project_id : "",
      resume_label: project ? project.name : prev.resume_label,
    }));
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!form.company.trim() || !form.role.trim()) {
      setError("Company and role are required.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const path = application ? `/api/applications/${application.id}` : "/api/applications";
      const data = await apiRequest<{ application: Application }>(path, {
        method: application ? "PUT" : "POST",
        body: JSON.stringify(form),
      });
      onSaved(data.application, !application);
    } catch (err) {
      setError(errMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const isEditing = Boolean(application);

  return (
    <div className="fixed inset-0 z-[200] overflow-y-auto bg-black/75 backdrop-blur-sm">
      <div
        className="flex min-h-full items-start justify-center px-4 py-6 sm:py-8"
        onMouseDown={(event) => {
          if (event.target === event.currentTarget) onClose();
        }}
      >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={isEditing ? "Edit application" : "Add application"}
        className="relative my-auto w-full max-w-2xl rounded-[26px] border border-white/10 bg-[#0c0c0e] p-6 shadow-[0_36px_100px_rgba(0,0,0,.8)] md:p-8"
      >
        <div className="mb-7 flex items-start justify-between gap-4">
          <div>
            <p className="mb-2 text-[10px] uppercase tracking-[.3em] text-muted">{isEditing ? "Update record" : "New record"}</p>
            <h2 className="text-2xl font-light tracking-[-.03em] md:text-3xl">
              {isEditing ? "Edit" : "Add an"} <span className="font-display italic">application.</span>
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-white/10 text-white/50 transition hover:border-white/25 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={submit} className="space-y-5" noValidate>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="app-company" className={LABEL_CLASS}>Company *</label>
              <input
                id="app-company"
                value={form.company}
                onChange={(e) => set("company", e.target.value)}
                placeholder="KPMG, Scuba.ai…"
                className={FIELD_CLASS}
                autoFocus
                disabled={saving}
              />
            </div>
            <div>
              <label htmlFor="app-role" className={LABEL_CLASS}>Role *</label>
              <input
                id="app-role"
                value={form.role}
                onChange={(e) => set("role", e.target.value)}
                placeholder="AI Engineer, GenAI Developer…"
                className={FIELD_CLASS}
                disabled={saving}
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="app-url" className={LABEL_CLASS}>Job link</label>
              <input
                id="app-url"
                value={form.job_url}
                onChange={(e) => set("job_url", e.target.value)}
                placeholder="https://company.com/careers/role"
                className={FIELD_CLASS}
                disabled={saving}
              />
            </div>

            <div>
              <label htmlFor="app-location" className={LABEL_CLASS}>Location</label>
              <input
                id="app-location"
                value={form.location}
                onChange={(e) => set("location", e.target.value)}
                placeholder="Bengaluru / Remote"
                className={FIELD_CLASS}
                disabled={saving}
              />
            </div>
            <div>
              <label htmlFor="app-source" className={LABEL_CLASS}>Source</label>
              <input
                id="app-source"
                value={form.source}
                onChange={(e) => set("source", e.target.value)}
                placeholder="LinkedIn, Referral, Careers page…"
                className={FIELD_CLASS}
                disabled={saving}
              />
            </div>

            <div>
              <label htmlFor="app-status" className={LABEL_CLASS}>Status</label>
              <select
                id="app-status"
                value={form.status}
                onChange={(e) => {
                  const value = e.target.value as ApplicationStatus;
                  setForm((prev) => ({
                    ...prev,
                    status: value,
                    applied_date: value === "applied" && !prev.applied_date ? todayISO() : prev.applied_date,
                  }));
                }}
                className={FIELD_CLASS}
                disabled={saving}
              >
                {STATUS_ORDER.map((value) => (
                  <option key={value} value={value} className="bg-[#0c0c0e]">{STATUS_META[value].label}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="app-priority" className={LABEL_CLASS}>Priority</label>
              <select
                id="app-priority"
                value={form.priority}
                onChange={(e) => set("priority", e.target.value as Priority)}
                className={FIELD_CLASS}
                disabled={saving}
              >
                {(["low", "medium", "high"] as Priority[]).map((value) => (
                  <option key={value} value={value} className="bg-[#0c0c0e]">{value[0].toUpperCase() + value.slice(1)}</option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="app-applied" className={LABEL_CLASS}>Applied on</label>
              <input
                id="app-applied"
                type="date"
                value={form.applied_date}
                onChange={(e) => set("applied_date", e.target.value)}
                className={FIELD_CLASS}
                disabled={saving}
              />
            </div>
            <div>
              <label htmlFor="app-next" className={LABEL_CLASS}>Next step date</label>
              <input
                id="app-next"
                type="date"
                value={form.next_step_date}
                onChange={(e) => set("next_step_date", e.target.value)}
                className={FIELD_CLASS}
                disabled={saving}
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="app-resume" className={LABEL_CLASS}>Resume version</label>
              <div className="grid gap-3 sm:grid-cols-2">
                {projects.length > 0 && (
                  <select
                    aria-label="Overleaf resume project"
                    value={projects.some((p) => p.project_id === form.resume_project_id) ? form.resume_project_id : ""}
                    onChange={(e) => selectProject(e.target.value)}
                    className={FIELD_CLASS}
                    disabled={saving}
                  >
                    <option value="" className="bg-[#0c0c0e]">Custom / no Overleaf project</option>
                    {projects.map((project) => (
                      <option key={project.project_id} value={project.project_id} className="bg-[#0c0c0e]">
                        {project.name}
                      </option>
                    ))}
                  </select>
                )}
                <input
                  id="app-resume"
                  value={form.resume_label}
                  onChange={(e) => set("resume_label", e.target.value)}
                  placeholder="e.g. AI Engineer — KPMG"
                  className={`${FIELD_CLASS} ${projects.length > 0 ? "" : "sm:col-span-2"}`}
                  disabled={saving}
                />
              </div>
              <p className="mt-2 text-[11px] leading-5 text-white/35">
                Link an Overleaf project so you can find which resume you sent for this application. Leave blank if you used an older PDF.
              </p>
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="app-notes" className={LABEL_CLASS}>Notes</label>
              <textarea
                id="app-notes"
                value={form.notes}
                onChange={(e) => set("notes", e.target.value)}
                rows={4}
                placeholder="Recruiter name, referral, follow-up plan, interview notes…"
                className={`${FIELD_CLASS} resize-y leading-6`}
                disabled={saving}
              />
            </div>
          </div>

          {error && (
            <div className="flex items-start gap-2.5 rounded-xl border border-rose-400/20 bg-rose-400/10 px-3.5 py-3 text-xs leading-5 text-rose-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex flex-col-reverse gap-3 border-t border-white/10 pt-5 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="rounded-full border border-white/10 px-6 py-3 text-sm text-white/65 transition hover:border-white/25 hover:text-white disabled:opacity-40"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || !form.company.trim() || !form.role.trim()}
              className="accent-gradient inline-flex items-center justify-center gap-2 rounded-full px-6 py-3 text-sm font-medium text-bg transition duration-300 hover:scale-[1.03] disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:scale-100"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : isEditing ? <CheckCircle2 className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
              {saving ? "Saving…" : isEditing ? "Save changes" : "Add application"}
            </button>
          </div>
        </form>
      </div>
      </div>
    </div>
  );
}

// ─── Delete confirm ──────────────────────────────────────────────────────────

function DeleteConfirm({
  application,
  deleting,
  onCancel,
  onConfirm,
}: {
  application: Application;
  deleting: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <div
      className="fixed inset-0 z-[210] grid place-items-center bg-black/75 px-4 backdrop-blur-sm"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !deleting) onCancel();
      }}
    >
      <div role="alertdialog" aria-modal="true" aria-label="Delete application" className="w-full max-w-sm rounded-3xl border border-white/10 bg-[#0c0c0e] p-6 shadow-2xl">
        <div className="mb-4 grid h-11 w-11 place-items-center rounded-full border border-rose-400/20 bg-rose-400/10 text-rose-300">
          <Trash2 className="h-4.5 w-4.5" />
        </div>
        <h3 className="mb-2 text-lg font-medium">Delete this application?</h3>
        <p className="mb-6 text-sm leading-6 text-muted">
          <span className="text-white/85">{application.company}</span> — {application.role} will be removed from your tracker. This can&apos;t be undone.
        </p>
        <div className="flex justify-end gap-3">
          <button
            type="button"
            onClick={onCancel}
            disabled={deleting}
            className="rounded-full border border-white/10 px-5 py-2.5 text-sm text-white/65 transition hover:border-white/25 hover:text-white disabled:opacity-40"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={deleting}
            className="inline-flex items-center gap-2 rounded-full bg-rose-400 px-5 py-2.5 text-sm font-medium text-[#1a0808] transition hover:bg-rose-300 disabled:opacity-50"
          >
            {deleting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Delete
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Application card ────────────────────────────────────────────────────────

function ApplicationCard({
  application,
  onEdit,
  onDelete,
}: {
  application: Application;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const status = STATUS_META[application.status] ?? STATUS_META.saved;
  const today = todayISO();
  const activeStatus = application.status === "saved" || application.status === "applied" || application.status === "interview";
  const nextStepOverdue = Boolean(application.next_step_date && activeStatus && application.next_step_date < today);
  const nextStepToday = Boolean(application.next_step_date && activeStatus && application.next_step_date === today);

  return (
    <article className="group flex flex-col rounded-2xl border border-stroke bg-surface/50 p-5 transition duration-300 hover:-translate-y-0.5 hover:border-white/20 hover:bg-surface/70">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="mb-1.5 flex flex-wrap items-center gap-2">
            <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-medium uppercase tracking-[.12em] ${status.pill}`}>
              <span className={`h-1.5 w-1.5 rounded-full ${status.dot}`} />
              {status.label}
            </span>
            <span className={`text-[10px] uppercase tracking-[.14em] ${PRIORITY_META[application.priority]?.badge ?? ""}`}>
              {application.priority}
            </span>
          </div>
          <h3 className="truncate text-lg font-medium text-white">{application.company}</h3>
          <p className="mt-0.5 text-sm text-muted">{application.role}</p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={onEdit}
            aria-label={`Edit ${application.company} application`}
            title="Edit"
            className="grid h-8 w-8 place-items-center rounded-full border border-transparent text-white/35 transition hover:border-white/10 hover:bg-white/5 hover:text-white"
          >
            <Pencil className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onDelete}
            aria-label={`Delete ${application.company} application`}
            title="Delete"
            className="grid h-8 w-8 place-items-center rounded-full border border-transparent text-white/35 transition hover:border-rose-400/20 hover:bg-rose-400/10 hover:text-rose-300"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap gap-x-4 gap-y-2 text-xs text-white/50">
        {application.location && (
          <span className="inline-flex items-center gap-1.5"><MapPin className="h-3.5 w-3.5 text-white/30" />{application.location}</span>
        )}
        {application.source && (
          <span className="inline-flex items-center gap-1.5"><Briefcase className="h-3.5 w-3.5 text-white/30" />{application.source}</span>
        )}
        {application.applied_date && (
          <span className="inline-flex items-center gap-1.5"><CalendarDays className="h-3.5 w-3.5 text-white/30" />Applied {formatDate(application.applied_date)}</span>
        )}
        {application.next_step_date && (
          <span className={`inline-flex items-center gap-1.5 ${nextStepOverdue ? "text-rose-300" : nextStepToday ? "text-amber-200" : ""}`}>
            <CalendarDays className="h-3.5 w-3.5 opacity-60" />
            Next: {formatDate(application.next_step_date)}{nextStepOverdue ? " (overdue)" : nextStepToday ? " (today)" : ""}
          </span>
        )}
      </div>

      {application.resume_label && (
        <div className="mt-3 inline-flex w-fit max-w-full items-center gap-1.5 rounded-full border border-white/10 bg-bg/60 px-3 py-1.5 text-[11px] text-white/55">
          <FileText className="h-3.5 w-3.5 shrink-0 text-[#a0cfff]/70" />
          <span className="truncate">{application.resume_label}</span>
        </div>
      )}

      {application.notes && (
        <p className="mt-3 line-clamp-3 whitespace-pre-line text-xs leading-5 text-white/45">{application.notes}</p>
      )}

      <div className="mt-4 flex items-center justify-between gap-3 border-t border-white/[.06] pt-4">
        {application.job_url ? (
          <a
            href={application.job_url}
            target="_blank"
            rel="noreferrer noopener"
            className="inline-flex items-center gap-1.5 text-xs text-[#a0cfff] transition hover:text-white"
          >
            View job posting <ArrowUpRight className="h-3.5 w-3.5" />
          </a>
        ) : (
          <span className="text-xs text-white/25">No job link saved</span>
        )}
        <span className="text-[10px] uppercase tracking-[.12em] text-white/25">
          Updated {formatDate(application.updated_at)}
        </span>
      </div>
    </article>
  );
}

// ─── Admin setup modal ───────────────────────────────────────────────────────

function SetupModal({
  onClose,
  onOverleafChanged,
}: {
  onClose: () => void;
  onOverleafChanged: () => void;
}) {
  const [security, setSecurity] = useState<SecurityStatus | null>(null);
  const [securityLoading, setSecurityLoading] = useState(true);
  const [securityError, setSecurityError] = useState("");
  const [rotating, setRotating] = useState(false);
  const [securityNote, setSecurityNote] = useState<Toast | null>(null);

  const [overleaf, setOverleaf] = useState<OverleafStatus | null>(null);
  const [overleafLoading, setOverleafLoading] = useState(true);
  const [startingBrowser, setStartingBrowser] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [overleafNote, setOverleafNote] = useState<Toast | null>(null);
  const [loginRequested, setLoginRequested] = useState(false);
  const [remoteOpen, setRemoteOpen] = useState(false);
  const [newWindowOpen, setNewWindowOpen] = useState(false);
  const newTabSeenActiveRef = useRef(false);
  const newTabStartedAtRef = useRef(0);
  const [remoteSnapshot, setRemoteSnapshot] = useState<RemoteBrowserSnapshot | null>(null);
  const [remoteBusy, setRemoteBusy] = useState(false);
  const [remoteError, setRemoteError] = useState("");
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const remoteOpenRef = useRef(false);
  const remoteBusyRef = useRef(false);
  const remoteRefreshTimer = useRef<number | null>(null);
  const remoteQueueRef = useRef<RemoteActionPayload[]>([]);
  const remoteNeedsRefreshRef = useRef(false);

  const loadOverleaf = useCallback(async () => {
    setOverleafLoading(true);
    try {
      const status = await apiRequest<OverleafStatus>("/api/overleaf/status");
      setOverleaf(status);
      if (status.login_running) setLoginRequested(true);
      if (status.remote_login_active && !status.remote_login_window) {
        remoteOpenRef.current = true;
        setRemoteOpen(true);
      }
    } catch (err) {
      setOverleaf({ configured: false, logged_in: false, message: errMessage(err) });
    } finally {
      setOverleafLoading(false);
    }
  }, []);

  const loadSecurity = useCallback(async () => {
    setSecurityLoading(true);
    setSecurityError("");
    try {
      setSecurity(await apiRequest<SecurityStatus>("/api/admin/security"));
    } catch (err) {
      setSecurityError(errMessage(err));
    } finally {
      setSecurityLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSecurity();
    void loadOverleaf();
  }, [loadSecurity, loadOverleaf]);

  const clearRemoteRefreshTimer = useCallback(() => {
    if (remoteRefreshTimer.current !== null) {
      window.clearTimeout(remoteRefreshTimer.current);
      remoteRefreshTimer.current = null;
    }
  }, []);

  const applyRemoteSnapshot = useCallback(
    (snap: RemoteBrowserSnapshot) => {
      if (snap.connected) {
        clearRemoteRefreshTimer();
        remoteQueueRef.current = [];
        remoteNeedsRefreshRef.current = false;
        remoteOpenRef.current = false;
        remoteBusyRef.current = false;
        setRemoteOpen(false);
        setRemoteBusy(false);
        setRemoteSnapshot(null);
        setLoginRequested(false);
        setOverleafNote({
          tone: "success",
          text: snap.message || "Overleaf connected. Your resume library is ready.",
        });
        onOverleafChanged();
        void loadOverleaf();
        return;
      }
      setRemoteSnapshot(snap);
    },
    [clearRemoteRefreshTimer, loadOverleaf, onOverleafChanged],
  );

  const refreshRemoteFrame = useCallback(async () => {
    if (!remoteOpenRef.current || remoteBusyRef.current) return;
    try {
      const snap = await apiRequest<RemoteBrowserSnapshot>("/api/overleaf/browser/screenshot");
      if (remoteOpenRef.current) applyRemoteSnapshot(snap);
    } catch (err) {
      remoteOpenRef.current = false;
      setRemoteOpen(false);
      setRemoteSnapshot(null);
      setRemoteError(errMessage(err));
      void loadOverleaf();
    }
  }, [applyRemoteSnapshot, loadOverleaf]);

  const closeRemoteBrowser = useCallback(async () => {
    clearRemoteRefreshTimer();
    const wasOpen = remoteOpenRef.current;
    remoteQueueRef.current = [];
    remoteNeedsRefreshRef.current = false;
    remoteOpenRef.current = false;
    remoteBusyRef.current = false;
    setRemoteOpen(false);
    setRemoteBusy(false);
    setRemoteSnapshot(null);
    setRemoteError("");
    if (wasOpen) {
      try {
        await fetch("/api/overleaf/browser/close", { method: "POST", credentials: "include" });
      } catch {
        // The backend also drops the process if the browser died on its own.
      }
    }
  }, [clearRemoteRefreshTimer]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !remoteOpenRef.current) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [onClose]);

  useEffect(
    () => () => {
      clearRemoteRefreshTimer();
      if (remoteOpenRef.current) {
        remoteOpenRef.current = false;
        void fetch("/api/overleaf/browser/close", {
          method: "POST",
          credentials: "include",
          keepalive: true,
        }).catch(() => undefined);
      }
    },
    [clearRemoteRefreshTimer],
  );

  useEffect(() => {
    if (!remoteOpen) return;
    let active = true;
    const poll = async () => {
      if (!active || !remoteOpenRef.current || remoteBusyRef.current) return;
      try {
        const snap = await apiRequest<RemoteBrowserSnapshot>("/api/overleaf/browser/screenshot");
        if (active && remoteOpenRef.current) applyRemoteSnapshot(snap);
      } catch (err) {
        if (!active) return;
        remoteOpenRef.current = false;
        setRemoteOpen(false);
        setRemoteSnapshot(null);
        setRemoteError(errMessage(err));
        void loadOverleaf();
      }
    };
    const timer = window.setInterval(() => void poll(), 2500);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [remoteOpen, applyRemoteSnapshot, loadOverleaf]);

  useEffect(() => {
    if (remoteOpen && !remoteSnapshot) void refreshRemoteFrame();
  }, [remoteOpen, remoteSnapshot, refreshRemoteFrame]);

  useEffect(() => {
    if (!newWindowOpen) return;
    let active = true;
    const check = async () => {
      if (!active) return;
      try {
        const status = await apiRequest<OverleafStatus>("/api/overleaf/status");
        if (!active) return;
        setOverleaf(status);
        if (status.logged_in) {
          newTabSeenActiveRef.current = false;
          setNewWindowOpen(false);
          setOverleafNote({ tone: "success", text: "Overleaf connected. Your resume library is ready." });
          onOverleafChanged();
          return;
        }
        if (status.remote_login_active) {
          newTabSeenActiveRef.current = true;
          return;
        }
        // The sign-in tab closes the remote browser when it is closed without
        // finishing. Only reset after it was seen active, or if it never
        // started within a reasonable window (e.g. blocked/closed immediately).
        if (newTabSeenActiveRef.current || Date.now() - newTabStartedAtRef.current > 20000) {
          newTabSeenActiveRef.current = false;
          setNewWindowOpen(false);
          void loadOverleaf();
        }
      } catch (err) {
        if (!active) return;
        newTabSeenActiveRef.current = false;
        setNewWindowOpen(false);
        setOverleafNote({ tone: "error", text: errMessage(err) });
      }
    };
    void check();
    const timer = window.setInterval(() => void check(), 2000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [newWindowOpen, loadOverleaf, onOverleafChanged]);

  useEffect(() => {
    if (!loginRequested) return;
    let active = true;
    const poll = async () => {
      try {
        const status = await apiRequest<OverleafStatus>("/api/overleaf/status");
        if (!active) return;
        setOverleaf(status);
        if (status.logged_in) {
          setLoginRequested(false);
          setOverleafNote({ tone: "success", text: "Overleaf connected. Your resume library is ready." });
          onOverleafChanged();
        } else if (!status.login_running && status.login_log) {
          setLoginRequested(false);
          const lastLine = status.login_log.split("\n").filter(Boolean).slice(-1)[0] ?? "The login window closed before sign-in completed.";
          setOverleafNote({ tone: "error", text: `Overleaf sign-in did not complete. ${lastLine}` });
        }
      } catch (err) {
        if (active) {
          setLoginRequested(false);
          setOverleafNote({ tone: "error", text: errMessage(err) });
        }
      }
    };
    void poll();
    const timer = window.setInterval(() => void poll(), 3000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [loginRequested, onOverleafChanged]);

  const generateSecret = async () => {
    setRotating(true);
    setSecurityNote(null);
    try {
      const data = await apiRequest<{ ok: boolean; session_secret_configured: boolean; message: string }>(
        "/api/admin/session-secret",
        { method: "POST" },
      );
      setSecurity((prev) => ({
        session_secret_configured: true,
        env_file_writable: prev?.env_file_writable ?? true,
      }));
      setSecurityNote({ tone: "success", text: data.message });
    } catch (err) {
      setSecurityNote({ tone: "error", text: errMessage(err) });
    } finally {
      setRotating(false);
    }
  };

  const openLoginBrowser = async () => {
    setStartingBrowser(true);
    setOverleafNote(null);
    try {
      const data = await apiRequest<{ started: boolean; message: string }>("/api/overleaf/login", { method: "POST" });
      setLoginRequested(true);
      setOverleafNote({ tone: "success", text: data.message });
    } catch (err) {
      setOverleafNote({ tone: "error", text: errMessage(err) });
      void loadOverleaf();
    } finally {
      setStartingBrowser(false);
    }
  };

  const prepareRemoteLoginTab = () => {
    setRemoteError("");
    setOverleafNote(null);
    setLoginRequested(false);
    newTabSeenActiveRef.current = false;
    newTabStartedAtRef.current = Date.now();
    setNewWindowOpen(true);
  };

  const executeRemoteAction = async (payload: RemoteActionPayload) => {
    const capture = payload.capture !== false;
    if (capture) {
      clearRemoteRefreshTimer();
      remoteNeedsRefreshRef.current = false;
    }
    try {
      const result = await apiRequest<RemoteBrowserSnapshot | { ok: boolean }>("/api/overleaf/browser/action", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      if ("connected" in result) {
        applyRemoteSnapshot(result);
      } else if (!capture) {
        remoteNeedsRefreshRef.current = true;
      }
    } catch (err) {
      remoteQueueRef.current = [];
      remoteNeedsRefreshRef.current = false;
      setRemoteError(errMessage(err));
    }
  };

  // Actions are queued so fast typing never drops keystrokes or reorders input.
  const remoteAction = (payload: RemoteActionPayload) => {
    if (!remoteOpenRef.current) return;
    remoteQueueRef.current.push(payload);
    if (remoteBusyRef.current) return;
    remoteBusyRef.current = true;
    setRemoteBusy(true);
    setRemoteError("");
    void (async () => {
      try {
        while (remoteQueueRef.current.length > 0 && remoteOpenRef.current) {
          const next = remoteQueueRef.current.shift();
          if (next) await executeRemoteAction(next);
        }
      } finally {
        remoteBusyRef.current = false;
        setRemoteBusy(false);
        if (remoteOpenRef.current && remoteNeedsRefreshRef.current) {
          remoteNeedsRefreshRef.current = false;
          clearRemoteRefreshTimer();
          remoteRefreshTimer.current = window.setTimeout(() => {
            remoteRefreshTimer.current = null;
            void refreshRemoteFrame();
          }, 160);
        }
      }
    })();
  };

  const handleRemoteKeyDown = (event: ReactKeyboardEvent<HTMLImageElement>) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "v") {
      event.preventDefault();
      void navigator.clipboard
        ?.readText()
        .then((text) => {
          if (text) remoteAction({ type: "text", text, capture: false });
        })
        .catch(() => setRemoteError("Clipboard access was blocked. Allow clipboard access or type the text instead."));
      return;
    }
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (REMOTE_BROWSER_KEYS.has(event.key)) {
      event.preventDefault();
      remoteAction({ type: "key", key: event.key });
    } else if (event.key.length === 1) {
      event.preventDefault();
      remoteAction({ type: "text", text: event.key, capture: false });
    }
  };

  const handleRemoteClick = (event: ReactMouseEvent<HTMLImageElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const x = (event.clientX - rect.left) / rect.width;
    const y = (event.clientY - rect.top) / rect.height;
    event.currentTarget.focus();
    void remoteAction({ type: "click", x, y });
  };

  const uploadSessionFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setUploading(true);
    setOverleafNote(null);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch("/api/overleaf/session", {
        method: "POST",
        credentials: "include",
        body: formData,
      });
      let payload: unknown = null;
      try {
        payload = await res.json();
      } catch {
        payload = null;
      }
      if (!res.ok) {
        const detail = (payload as { detail?: unknown } | null)?.detail;
        throw new Error(typeof detail === "string" ? detail : `Upload failed (${res.status}).`);
      }
      const data = payload as { ok: boolean; logged_in: boolean; message: string };
      if (data.logged_in) {
        setLoginRequested(false);
        setOverleafNote({ tone: "success", text: data.message || "Session file uploaded and verified." });
        onOverleafChanged();
        await loadOverleaf();
      } else {
        setOverleafNote({ tone: "error", text: data.message || "Session file saved, but Overleaf did not accept it." });
        await loadOverleaf();
      }
    } catch (err) {
      setOverleafNote({ tone: "error", text: errMessage(err) });
    } finally {
      setUploading(false);
    }
  };

  const browserSupported = overleaf?.browser_launch_supported === true;
  const remoteSupported = overleaf?.remote_login_supported === true;
  const overleafConnected = Boolean(overleaf?.configured && overleaf?.logged_in);
  const remoteWindowActive = Boolean(overleaf?.remote_login_active && overleaf?.remote_login_window);
  const waitingForBrowser = loginRequested && !overleafConnected;
  const remoteWaiting = remoteOpen && !overleafConnected;
  const waitingForSignIn = waitingForBrowser || remoteWaiting || newWindowOpen;

  const copyToClipboard = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Clipboard access can be blocked; the command is still visible to copy manually.
    }
  };

  return (
    <div className="fixed inset-0 z-[200] overflow-y-auto bg-black/75 backdrop-blur-sm">
      <div
        className="flex min-h-full items-start justify-center px-4 py-6 sm:py-8"
        onMouseDown={(event) => {
          if (event.target === event.currentTarget) onClose();
        }}
      >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Admin setup"
        className="relative my-auto w-full max-w-2xl rounded-[26px] border border-white/10 bg-[#0c0c0e] p-6 shadow-[0_36px_100px_rgba(0,0,0,.8)] md:p-8"
      >
        <div className="mb-7 flex items-start justify-between gap-4">
          <div>
            <p className="mb-2 flex items-center gap-2 text-[10px] uppercase tracking-[.3em] text-muted">
              <Settings className="h-3.5 w-3.5" /> Admin setup
            </p>
            <h2 className="text-2xl font-light tracking-[-.03em] md:text-3xl">
              Security &amp; <span className="font-display italic">connections.</span>
            </h2>
            <p className="mt-2 text-sm leading-6 text-muted">
              Generate your session signing secret and connect Overleaf without touching the command line.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close admin setup"
            className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-white/10 text-white/50 transition hover:border-white/25 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-5">
          {/* Session secret */}
          <section className="rounded-2xl border border-stroke bg-surface/40 p-5">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
              <div className="flex items-start gap-3">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-white/10 bg-white/[.03] text-[#a0cfff]">
                  <KeyRound className="h-4 w-4" />
                </span>
                <div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h3 className="text-base font-medium">Session signing secret</h3>
                    {!securityLoading && security && (
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[9px] uppercase tracking-[.14em] ${
                          security.session_secret_configured
                            ? "border-emerald-300/20 bg-emerald-400/10 text-emerald-200"
                            : "border-amber-300/20 bg-amber-400/10 text-amber-200"
                        }`}
                      >
                        {security.session_secret_configured ? "Configured" : "Password fallback"}
                      </span>
                    )}
                  </div>
                  <p className="mt-1.5 max-w-lg text-xs leading-5 text-muted">
                    Signs the admin login cookie. The dashboard can generate a cryptographically random secret and write it straight to{" "}
                    <code className="rounded bg-white/[.06] px-1.5 py-0.5 text-[10px] text-white/60">backend/.env</code>.
                  </p>
                </div>
              </div>
            </div>

            <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-[11px] leading-5 text-white/35">
                Rotating signs out other browsers immediately; this window stays signed in.
              </p>
              <button
                type="button"
                onClick={() => void generateSecret()}
                disabled={rotating || securityLoading || security?.env_file_writable === false || Boolean(securityError)}
                className="gradient-border inline-flex shrink-0 items-center justify-center gap-2 rounded-full bg-text-primary px-5 py-2.5 text-xs text-bg transition duration-300 hover:scale-[1.03] disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:scale-100"
              >
                {rotating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <KeyRound className="h-3.5 w-3.5" />}
                {rotating ? "Generating…" : security?.session_secret_configured ? "Rotate secret" : "Generate & save secret"}
              </button>
            </div>

            {!securityLoading && security?.env_file_writable === false && (
              <div className="mt-3 flex items-start gap-2.5 rounded-xl border border-amber-300/20 bg-amber-400/10 px-3.5 py-3 text-xs leading-5 text-amber-200">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>backend/.env is read-only for the backend process. Fix its permissions on the server, then refresh.</span>
              </div>
            )}
            {securityError && (
              <div className="mt-3 flex items-start gap-2.5 rounded-xl border border-rose-400/20 bg-rose-400/10 px-3.5 py-3 text-xs leading-5 text-rose-200">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{securityError}</span>
              </div>
            )}
            {securityNote && (
              <div
                role="status"
                className={`mt-3 flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-xs leading-5 ${
                  securityNote.tone === "success"
                    ? "border-emerald-300/20 bg-emerald-400/10 text-emerald-200"
                    : "border-rose-400/20 bg-rose-400/10 text-rose-200"
                }`}
              >
                {securityNote.tone === "success" ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> : <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />}
                <span>{securityNote.text}</span>
              </div>
            )}
          </section>

          {/* Overleaf login */}
          <section className="rounded-2xl border border-stroke bg-surface/40 p-5">
            <div className="flex items-start gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-white/10 bg-white/[.03] text-[#a0cfff]">
                <FileText className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h3 className="text-base font-medium">Overleaf login</h3>
                  {!overleafLoading && overleaf && (
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[9px] uppercase tracking-[.14em] ${
                        waitingForSignIn
                          ? "border-sky-300/20 bg-sky-400/10 text-sky-200"
                          : overleafConnected
                            ? "border-emerald-300/20 bg-emerald-400/10 text-emerald-200"
                            : "border-amber-300/20 bg-amber-400/10 text-amber-200"
                      }`}
                    >
                      {waitingForSignIn && <Loader2 className="h-2.5 w-2.5 animate-spin" />}
                      {waitingForSignIn ? "Waiting for sign-in" : overleafConnected ? "Connected" : "Session needed"}
                    </span>
                  )}
                </div>
                <p className="mt-1.5 max-w-lg text-xs leading-5 text-muted">
                  Authenticate once and reuse the saved Overleaf session for listing, pulling, and pushing resume projects.
                </p>
              </div>
            </div>

            {overleafLoading ? (
              <div className="mt-4 flex items-center gap-2.5 rounded-xl border border-white/10 bg-bg/40 px-3.5 py-3 text-xs text-white/45">
                <Loader2 className="h-4 w-4 animate-spin" /> Checking Overleaf connection…
              </div>
            ) : (
              <>
                {overleaf?.message && (
                  <p className={`mt-3 text-xs leading-5 ${overleafConnected ? "text-emerald-200/80" : "text-white/45"}`}>
                    {overleaf.message}
                  </p>
                )}

                {overleaf?.configured && (
                  <div className="mt-4 flex flex-col gap-2.5 sm:flex-row sm:flex-wrap">
                    {remoteSupported && (
                      <a
                        href="/login/overleaf"
                        target="_blank"
                        role="button"
                        aria-disabled={remoteOpen || newWindowOpen || waitingForBrowser || uploading}
                        onClick={(event) => {
                          if (remoteOpen || newWindowOpen || waitingForBrowser || uploading) {
                            event.preventDefault();
                            return;
                          }
                          prepareRemoteLoginTab();
                        }}
                        className={`accent-gradient inline-flex items-center justify-center gap-2 rounded-full px-5 py-2.5 text-xs font-medium text-bg transition duration-300 hover:scale-[1.03] ${
                          remoteOpen || newWindowOpen || waitingForBrowser || uploading
                            ? "pointer-events-none cursor-not-allowed opacity-45"
                            : ""
                        }`}
                      >
                        {remoteWaiting || newWindowOpen ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <ArrowUpRight className="h-3.5 w-3.5" />
                        )}
                        {remoteWaiting
                          ? "Signing in below…"
                          : newWindowOpen
                            ? "Sign-in tab open…"
                            : remoteWindowActive
                              ? "Reopen sign-in tab"
                              : overleafConnected
                                ? "Reconnect in new tab"
                                : "Sign in in new tab"}
                      </a>
                    )}

                    {browserSupported && (
                      <button
                        type="button"
                        onClick={() => void openLoginBrowser()}
                        disabled={startingBrowser || waitingForSignIn || remoteOpen}
                        className={
                          remoteSupported
                            ? "inline-flex items-center justify-center gap-2 rounded-full border border-white/10 bg-white/[.04] px-5 py-2.5 text-xs text-white/70 transition hover:border-[#89aacc]/50 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                            : "accent-gradient inline-flex items-center justify-center gap-2 rounded-full px-5 py-2.5 text-xs font-medium text-bg transition duration-300 hover:scale-[1.03] disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:scale-100"
                        }
                      >
                        {startingBrowser || waitingForBrowser ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <ArrowUpRight className="h-3.5 w-3.5" />
                        )}
                        {waitingForBrowser
                          ? "Waiting for sign-in…"
                          : overleafConnected
                            ? "Reconnect on desktop"
                            : "Open desktop browser"}
                      </button>
                    )}

                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".json,application/json"
                      className="hidden"
                      onChange={(event) => void uploadSessionFile(event)}
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={uploading || waitingForSignIn || remoteOpen}
                      className="inline-flex items-center justify-center gap-2 rounded-full border border-white/10 bg-white/[.04] px-5 py-2.5 text-xs text-white/70 transition hover:border-[#89aacc]/50 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      {uploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
                      {uploading ? "Uploading…" : overleafConnected ? "Replace session file" : "Upload storage_state.json"}
                    </button>
                  </div>
                )}

                {overleaf?.configured && remoteOpen && (
                  <div className="mt-4 rounded-2xl border border-sky-300/20 bg-black/40 p-3">
                    <div className="mb-2.5 flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2 text-[11px] text-sky-200">
                        <Loader2 className="h-3 w-3 shrink-0 animate-spin" />
                        <span className="truncate">Sign in to Overleaf below.</span>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void remoteAction({ type: "reload" })}
                          disabled={remoteBusy}
                          className="inline-flex items-center gap-1.5 rounded-full border border-white/10 px-2.5 py-1 text-[10px] text-white/55 transition hover:border-white/25 hover:text-white disabled:opacity-40"
                        >
                          <RefreshCw className={`h-3 w-3 ${remoteBusy ? "animate-spin" : ""}`} /> Reload
                        </button>
                        <button
                          type="button"
                          onClick={() => void closeRemoteBrowser()}
                          className="inline-flex items-center gap-1.5 rounded-full border border-white/10 px-2.5 py-1 text-[10px] text-white/55 transition hover:border-white/25 hover:text-white"
                        >
                          <X className="h-3 w-3" /> Close
                        </button>
                      </div>
                    </div>

                    <div className="relative overflow-hidden rounded-xl border border-white/10 bg-white/[.04]">
                      {remoteSnapshot?.image ? (
                        <img
                          src={`data:image/jpeg;base64,${remoteSnapshot.image}`}
                          alt="Overleaf sign-in browser"
                          tabIndex={0}
                          draggable={false}
                          onKeyDown={handleRemoteKeyDown}
                          onClick={handleRemoteClick}
                          onPaste={(event) => {
                            const text = event.clipboardData.getData("text");
                            if (text) {
                              event.preventDefault();
                              void remoteAction({ type: "text", text, capture: false });
                            }
                          }}
                          className="block w-full cursor-crosshair select-none outline-none ring-sky-300/40 focus:ring-2"
                        />
                      ) : (
                        <div className="grid h-72 place-items-center text-xs text-white/40">
                          <span className="inline-flex items-center gap-2">
                            <Loader2 className="h-4 w-4 animate-spin" /> Loading Overleaf sign-in page…
                          </span>
                        </div>
                      )}
                      {remoteBusy && (
                        <div className="pointer-events-none absolute inset-0 grid place-items-center bg-black/20">
                          <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-black/70 px-3 py-1.5 text-[10px] text-white/70">
                            <Loader2 className="h-3 w-3 animate-spin" /> Working…
                          </span>
                        </div>
                      )}
                    </div>

                    <p className="mt-2 truncate font-mono text-[10px] text-white/35" title={remoteSnapshot?.url}>
                      {remoteSnapshot?.url || "Loading Overleaf…"}
                    </p>
                    <p className="mt-1.5 text-[11px] leading-5 text-white/40">
                      Click a field in the page, then type or press <kbd className="rounded bg-white/10 px-1">Ctrl+V</kbd> to paste.{" "}
                      <kbd className="rounded bg-white/10 px-1">Tab</kbd> moves to the next field and{" "}
                      <kbd className="rounded bg-white/10 px-1">Enter</kbd> submits. This panel closes automatically once you are signed in.
                    </p>
                  </div>
                )}

                {newWindowOpen && (
                  <div className="mt-3 flex items-start gap-2.5 rounded-xl border border-sky-300/20 bg-sky-400/10 px-3.5 py-3 text-xs leading-5 text-sky-200">
                    <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin" />
                    <span>
                      Complete the Overleaf sign-in in the new tab that opened. This panel updates automatically once
                      the session is saved.
                    </span>
                  </div>
                )}

                {overleaf?.configured && remoteSupported && !remoteOpen && !newWindowOpen && (
                  <p className="mt-3 text-[11px] leading-5 text-white/35">
                    Opens a new tab with a live browser running on the server, so Google/email sign-in works on EC2
                    too. Your Overleaf session is saved automatically once you reach your projects.
                  </p>
                )}

                {overleaf?.configured && browserSupported && !remoteSupported && (
                  <p className="mt-3 text-[11px] leading-5 text-white/35">
                    The login browser opens on the machine running the backend. Sign in there (2FA works normally); this panel updates automatically once the session is saved.
                  </p>
                )}

                {overleaf?.configured && !browserSupported && !remoteSupported && (
                  <div className="mt-3 rounded-xl border border-amber-300/20 bg-amber-400/10 px-3.5 py-3 text-[11px] leading-5 text-amber-100/80">
                    <p className="mb-1 font-medium text-amber-200">No desktop display on this server</p>
                    <p>
                      Run the login script on your computer, then upload the saved session file here.
                    </p>
                    <div className="mt-2 flex items-center gap-2">
                      <code className="min-w-0 flex-1 overflow-x-auto whitespace-nowrap rounded-lg border border-white/10 bg-black/35 px-2.5 py-2 font-mono text-[10px] text-white/60">
                        {WINDOWS_LOGIN_CMD}
                      </code>
                      <button
                        type="button"
                        onClick={() => void copyToClipboard(WINDOWS_LOGIN_CMD)}
                        className="shrink-0 rounded-full border border-white/10 px-3 py-1.5 text-[10px] text-white/55 transition hover:border-white/25 hover:text-white"
                      >
                        Copy
                      </button>
                    </div>
                    <p className="mt-2 text-white/40">
                      Then upload <code className="text-white/60">overleaf-resume-master/.auth/storage_state.json</code>.
                    </p>
                  </div>
                )}

                {remoteError && (
                  <div
                    role="alert"
                    className="mt-3 flex items-start gap-2.5 rounded-xl border border-rose-400/20 bg-rose-400/10 px-3.5 py-3 text-xs leading-5 text-rose-200"
                  >
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{remoteError}</span>
                  </div>
                )}

                {overleaf?.configured && !overleafConnected && !waitingForBrowser && overleaf.login_log && (
                  <details className="mt-3 rounded-xl border border-white/10 bg-black/30 px-3.5 py-2.5 text-[11px] text-white/45">
                    <summary className="cursor-pointer select-none text-white/50">Login browser output</summary>
                    <pre className="mt-2 max-h-32 overflow-auto whitespace-pre-wrap break-words font-mono text-[10px] leading-5 text-white/40">
                      {overleaf.login_log}
                    </pre>
                  </details>
                )}

                {overleafNote && (
                  <div
                    role="status"
                    className={`mt-3 flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-xs leading-5 ${
                      overleafNote.tone === "success"
                        ? "border-emerald-300/20 bg-emerald-400/10 text-emerald-200"
                        : "border-rose-400/20 bg-rose-400/10 text-rose-200"
                    }`}
                  >
                    {overleafNote.tone === "success" ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> : <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />}
                    <span>{overleafNote.text}</span>
                  </div>
                )}

                {overleaf && !overleaf.configured && (
                  <p className="mt-3 rounded-xl border border-white/10 bg-black/30 px-3.5 py-3 text-[11px] leading-5 text-white/40">
                    Overleaf MCP dependencies are missing on the server. Install `overleaf-resume-master` requirements and Playwright Chromium, then refresh.
                  </p>
                )}
              </>
            )}
          </section>
        </div>

        <div className="mt-6 flex justify-end border-t border-white/10 pt-5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-full border border-white/10 px-6 py-2.5 text-sm text-white/65 transition hover:border-white/25 hover:text-white"
          >
            Done
          </button>
        </div>
      </div>
      </div>
    </div>
  );
}

// ─── Dashboard ───────────────────────────────────────────────────────────────

function Dashboard({ email, onLoggedOut }: { email: string; onLoggedOut: () => void }) {
  const [applications, setApplications] = useState<Application[]>([]);
  const [loadingApps, setLoadingApps] = useState(true);
  const [appsError, setAppsError] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | ApplicationStatus>("all");
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Application | null>(null);
  const [presetProjectId, setPresetProjectId] = useState<string | undefined>(undefined);
  const [deleteTarget, setDeleteTarget] = useState<Application | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);
  const [setupOpen, setSetupOpen] = useState(false);

  const [overleafStatus, setOverleafStatus] = useState<OverleafStatus | null>(null);
  const [projects, setProjects] = useState<OverleafProject[]>([]);
  const [overleafLoading, setOverleafLoading] = useState(true);
  const [overleafReload, setOverleafReload] = useState(0);
  const refreshOverleaf = useCallback(() => setOverleafReload((n) => n + 1), []);
  const [projectsError, setProjectsError] = useState("");
  const [pullingId, setPullingId] = useState<string | null>(null);
  const [overleafNote, setOverleafNote] = useState<Toast | null>(null);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const loadApplications = useCallback(async () => {
    setLoadingApps(true);
    setAppsError("");
    try {
      const data = await apiRequest<{ applications: Application[] }>("/api/applications");
      setApplications(data.applications ?? []);
    } catch (err) {
      const message = errMessage(err);
      if (/not authenticated/i.test(message)) {
        onLoggedOut();
        return;
      }
      setAppsError(message);
    } finally {
      setLoadingApps(false);
    }
  }, [onLoggedOut]);

  useEffect(() => {
    void loadApplications();
  }, [loadApplications]);

  useEffect(() => {
    let active = true;
    setOverleafLoading(true);
    setProjectsError("");
    (async () => {
      try {
        const status = await apiRequest<OverleafStatus>("/api/overleaf/status");
        if (!active) return;
        setOverleafStatus(status);
        if (status.configured && status.logged_in) {
          try {
            const data = await apiRequest<{ projects: OverleafProject[] }>("/api/overleaf/projects");
            if (active) setProjects(data.projects ?? []);
          } catch (err) {
            if (active) {
              setProjects([]);
              setProjectsError(errMessage(err));
            }
          }
        } else {
          setProjects([]);
        }
      } catch (err) {
        if (active) {
          setOverleafStatus({ configured: false, logged_in: false, message: errMessage(err) });
          setProjects([]);
        }
      } finally {
        if (active) setOverleafLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [overleafReload]);

  const stats = useMemo(() => {
    const total = applications.length;
    const inProgress = applications.filter((a) => a.status === "saved" || a.status === "applied").length;
    const interviews = applications.filter((a) => a.status === "interview").length;
    const offers = applications.filter((a) => a.status === "offer").length;
    const active = applications.filter((a) => a.status !== "rejected" && a.status !== "withdrawn").length;
    return { total, inProgress, interviews, offers, active };
  }, [applications]);

  const counts = useMemo(() => {
    const result: Record<string, number> = { all: applications.length };
    for (const status of STATUS_ORDER) result[status] = 0;
    for (const app of applications) result[app.status] = (result[app.status] ?? 0) + 1;
    return result;
  }, [applications]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return applications.filter((app) => {
      if (statusFilter !== "all" && app.status !== statusFilter) return false;
      if (!term) return true;
      return [app.company, app.role, app.location, app.source, app.notes, app.resume_label, STATUS_META[app.status]?.label ?? app.status]
        .join(" ")
        .toLowerCase()
        .includes(term);
    });
  }, [applications, search, statusFilter]);

  const openNew = (projectId?: string) => {
    setEditing(null);
    setPresetProjectId(projectId);
    setModalOpen(true);
  };

  const openEdit = (application: Application) => {
    setEditing(application);
    setPresetProjectId(undefined);
    setModalOpen(true);
  };

  const handleSaved = (saved: Application, isNew: boolean) => {
    setApplications((prev) => (isNew ? [saved, ...prev] : prev.map((app) => (app.id === saved.id ? saved : app))));
    setModalOpen(false);
    setEditing(null);
    setPresetProjectId(undefined);
    setToast({ tone: "success", text: isNew ? `${saved.company} added to your tracker.` : `${saved.company} updated.` });
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiRequest(`/api/applications/${deleteTarget.id}`, { method: "DELETE" });
      setApplications((prev) => prev.filter((app) => app.id !== deleteTarget.id));
      setToast({ tone: "success", text: `${deleteTarget.company} removed.` });
      setDeleteTarget(null);
    } catch (err) {
      setToast({ tone: "error", text: errMessage(err) });
    } finally {
      setDeleting(false);
    }
  };

  const pullProject = async (project: OverleafProject) => {
    setPullingId(project.project_id);
    setOverleafNote(null);
    try {
      const data = await apiRequest<{ ok: boolean; files?: string[]; local_dir?: string }>("/api/overleaf/pull", {
        method: "POST",
        body: JSON.stringify({ project_id: project.project_id }),
      });
      setOverleafNote({
        tone: "success",
        text: `Pulled ${data.files?.length ?? 0} file(s) from “${project.name}” into ${data.local_dir ?? "projects/"}.`,
      });
    } catch (err) {
      setOverleafNote({ tone: "error", text: errMessage(err) });
    } finally {
      setPullingId(null);
    }
  };

  const logout = async () => {
    try {
      await apiRequest("/api/auth/logout", { method: "POST" });
    } catch {
      // Ignore and clear the local session view regardless.
    }
    onLoggedOut();
  };

  const statCards: { label: string; value: number; hint: string; icon: ReactNode }[] = [
    { label: "Total tracked", value: stats.total, hint: "All applications", icon: <Briefcase className="h-4 w-4" /> },
    { label: "In progress", value: stats.inProgress, hint: "Saved + applied", icon: <CalendarDays className="h-4 w-4" /> },
    { label: "Interviews", value: stats.interviews, hint: "Active conversations", icon: <CheckCircle2 className="h-4 w-4" /> },
    { label: "Offers", value: stats.offers, hint: "Ready to decide", icon: <Trophy className="h-4 w-4" /> },
  ];

  const windowsLoginCmd = "overleaf-resume-master\\.venv\\Scripts\\python.exe overleaf-resume-master\\scripts\\overleaf_login.py";

  return (
    <div className="relative min-h-screen overflow-hidden bg-bg text-text-primary">
      <div className="accent-gradient pointer-events-none absolute -right-52 top-[-10rem] h-[34rem] w-[34rem] rounded-full opacity-[.09] blur-[170px]" />
      <div className="noise pointer-events-none absolute inset-0" />

      <header className="sticky top-0 z-30 border-b border-white/10 bg-bg/80 backdrop-blur-xl">
        <div className="mx-auto flex max-w-[1280px] items-center justify-between gap-4 px-5 py-3.5 md:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <a href="/" aria-label="Back to portfolio" className="group grid h-10 w-10 shrink-0 place-items-center rounded-full accent-gradient">
              <span className="grid h-[38px] w-[38px] place-items-center rounded-full bg-bg font-display text-sm italic transition group-hover:scale-90">DG</span>
            </a>
            <div className="min-w-0">
              <p className="truncate text-sm font-medium leading-tight">Application Tracker</p>
              <p className="truncate text-[10px] uppercase tracking-[.2em] text-muted">Private admin</p>
            </div>
          </div>
          <div className="flex items-center gap-2 sm:gap-3">
            <span className="hidden max-w-[210px] truncate text-xs text-white/40 md:inline">{email}</span>
            <button
              type="button"
              onClick={() => setSetupOpen(true)}
              aria-label="Admin setup"
              title="Admin setup"
              className="inline-flex items-center gap-1.5 rounded-full border border-white/10 px-4 py-2 text-xs text-white/60 transition hover:border-[#89aacc]/50 hover:bg-white/[.04] hover:text-white"
            >
              <Settings className="h-3.5 w-3.5" /> <span className="hidden sm:inline">Setup</span>
            </button>
            <a
              href="/"
              className="hidden items-center gap-1.5 rounded-full border border-white/10 px-4 py-2 text-xs text-white/60 transition hover:border-white/25 hover:text-white sm:inline-flex"
            >
              Portfolio <ArrowUpRight className="h-3.5 w-3.5" />
            </a>
            <button
              type="button"
              onClick={() => void logout()}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/10 px-4 py-2 text-xs text-white/60 transition hover:border-rose-400/25 hover:bg-rose-400/10 hover:text-rose-200"
            >
              <LogOut className="h-3.5 w-3.5" /> <span className="hidden sm:inline">Sign out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="relative z-10 mx-auto max-w-[1280px] px-5 py-10 md:px-8 md:py-14">
        {/* Intro */}
        <div className="mb-10 flex flex-col justify-between gap-6 md:flex-row md:items-end">
          <div>
            <div className="mb-4 flex items-center gap-3">
              <span className="h-px w-8 bg-stroke" />
              <span className="text-[10px] uppercase tracking-[.35em] text-muted">Job search command center</span>
            </div>
            <h1 className="text-4xl font-light tracking-[-.045em] md:text-6xl">
              Track every <span className="font-display italic">application.</span>
            </h1>
            <p className="mt-4 max-w-xl text-sm leading-7 text-muted">
              Keep roles, statuses, follow-ups, and the exact resume version you sent in one place.
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => exportCsv(applications)}
              disabled={applications.length === 0}
              className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-surface/60 px-5 py-3 text-xs text-white/65 transition hover:border-white/25 hover:text-white disabled:cursor-not-allowed disabled:opacity-35"
            >
              <Download className="h-3.5 w-3.5" /> Export CSV
            </button>
            <button
              type="button"
              onClick={() => openNew()}
              className="gradient-border inline-flex items-center gap-2 rounded-full bg-text-primary px-6 py-3 text-sm text-bg transition duration-300 hover:scale-[1.03]"
            >
              <Plus className="h-4 w-4" /> Add application
            </button>
          </div>
        </div>

        {/* Stats */}
        <div className="mb-9 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {statCards.map((card) => (
            <div key={card.label} className="rounded-2xl border border-stroke bg-surface/50 p-5">
              <div className="mb-4 flex items-center justify-between">
                <span className="text-[10px] uppercase tracking-[.2em] text-muted">{card.label}</span>
                <span className="grid h-8 w-8 place-items-center rounded-full border border-white/10 bg-white/[.03] text-[#a0cfff]/80">{card.icon}</span>
              </div>
              <p className="font-display text-4xl italic leading-none md:text-5xl">{card.value}</p>
              <p className="mt-2 text-[10px] uppercase tracking-[.14em] text-white/30">{card.hint}</p>
            </div>
          ))}
        </div>

        {/* Toolbar */}
        <div className="mb-5 flex flex-col gap-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative w-full sm:max-w-sm">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-white/30" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search company, role, notes…"
                aria-label="Search applications"
                className={`${FIELD_CLASS} rounded-full py-2.5 pl-10 pr-9`}
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  aria-label="Clear search"
                  className="absolute right-3 top-1/2 grid h-6 w-6 -translate-y-1/2 place-items-center rounded-full text-white/35 transition hover:bg-white/10 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            <div className="flex items-center gap-2 text-xs text-white/35">
              <span>{filtered.length} of {applications.length} shown</span>
              <button
                type="button"
                onClick={() => void loadApplications()}
                aria-label="Refresh applications"
                title="Refresh"
                className="grid h-8 w-8 place-items-center rounded-full border border-white/10 text-white/45 transition hover:border-white/25 hover:text-white"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loadingApps ? "animate-spin" : ""}`} />
              </button>
            </div>
          </div>

          <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <button
              type="button"
              onClick={() => setStatusFilter("all")}
              className={`shrink-0 rounded-full border px-3.5 py-1.5 text-[11px] transition ${
                statusFilter === "all" ? "border-[#89aacc]/50 bg-[#102136] text-white" : "border-white/10 bg-white/[.03] text-white/50 hover:text-white"
              }`}
            >
              All <span className="ml-1 text-white/35">{counts.all ?? 0}</span>
            </button>
            {STATUS_ORDER.map((value) => (
              <button
                key={value}
                type="button"
                onClick={() => setStatusFilter(value)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-[11px] transition ${
                  statusFilter === value ? "border-[#89aacc]/50 bg-[#102136] text-white" : "border-white/10 bg-white/[.03] text-white/50 hover:text-white"
                }`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${STATUS_META[value].dot}`} />
                {STATUS_META[value].label} <span className="text-white/35">{counts[value] ?? 0}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Applications */}
        {appsError && (
          <div className="mb-5 flex items-start justify-between gap-4 rounded-2xl border border-rose-400/20 bg-rose-400/10 px-4 py-3.5 text-xs leading-5 text-rose-200">
            <span className="flex items-start gap-2.5"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {appsError}</span>
            <button type="button" onClick={() => void loadApplications()} className="shrink-0 underline underline-offset-2 hover:text-white">Retry</button>
          </div>
        )}

        {loadingApps ? (
          <div className="grid gap-4 lg:grid-cols-2">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="h-48 animate-pulse rounded-2xl border border-stroke bg-surface/40" />
            ))}
          </div>
        ) : applications.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-white/15 bg-surface/30 px-6 py-16 text-center">
            <span className="mx-auto mb-5 grid h-14 w-14 place-items-center rounded-full border border-white/10 bg-white/[.03] text-[#a0cfff]">
              <Briefcase className="h-5 w-5" />
            </span>
            <h2 className="mb-2 text-xl font-medium">No applications tracked yet</h2>
            <p className="mx-auto mb-7 max-w-md text-sm leading-6 text-muted">
              Add the first role you&apos;re applying to, or the next one you&apos;re targeting. You can log the resume version and follow-up dates as you go.
            </p>
            <button
              type="button"
              onClick={() => openNew()}
              className="gradient-border inline-flex items-center gap-2 rounded-full bg-text-primary px-6 py-3 text-sm text-bg transition duration-300 hover:scale-[1.03]"
            >
              <Plus className="h-4 w-4" /> Add your first application
            </button>
          </div>
        ) : filtered.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-white/15 bg-surface/30 px-6 py-14 text-center">
            <p className="mb-2 text-base font-medium">No applications match your filters</p>
            <p className="mb-6 text-sm text-muted">Try a different search or status.</p>
            <button
              type="button"
              onClick={() => { setSearch(""); setStatusFilter("all"); }}
              className="rounded-full border border-white/10 px-5 py-2.5 text-xs text-white/65 transition hover:border-white/25 hover:text-white"
            >
              Clear filters
            </button>
          </div>
        ) : (
          <div className="grid gap-4 lg:grid-cols-2">
            {filtered.map((application) => (
              <ApplicationCard
                key={application.id}
                application={application}
                onEdit={() => openEdit(application)}
                onDelete={() => setDeleteTarget(application)}
              />
            ))}
          </div>
        )}

        {/* Overleaf resume library */}
        <section className="mt-12 rounded-3xl border border-stroke bg-surface/40 p-6 md:p-7">
          <div className="mb-5 flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
            <div className="flex items-start gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-white/10 bg-white/[.03] text-[#a0cfff]">
                <FileText className="h-4 w-4" />
              </span>
              <div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <h2 className="text-lg font-medium">Resume library</h2>
                  <span className="rounded-full border border-white/10 px-2.5 py-0.5 text-[9px] uppercase tracking-[.16em] text-white/40">Overleaf MCP</span>
                </div>
                <p className="mt-1 max-w-xl text-xs leading-5 text-muted">
                  Pull resume source from Overleaf and link each version to the applications you send it to.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOverleafReload((n) => n + 1)}
              aria-label="Refresh Overleaf status"
              className="inline-flex shrink-0 items-center gap-2 self-start rounded-full border border-white/10 px-4 py-2 text-xs text-white/55 transition hover:border-white/25 hover:text-white"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${overleafLoading ? "animate-spin" : ""}`} /> Refresh
            </button>
          </div>

          {overleafLoading ? (
            <div className="flex items-center gap-2.5 rounded-2xl border border-white/10 bg-bg/40 px-4 py-4 text-xs text-white/45">
              <Loader2 className="h-4 w-4 animate-spin" /> Checking Overleaf connection…
            </div>
          ) : overleafStatus?.configured && overleafStatus.logged_in ? (
            <>
              <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-emerald-300/20 bg-emerald-400/10 px-3 py-1.5 text-[10px] uppercase tracking-[.14em] text-emerald-200">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-300" /> Connected to Overleaf
              </div>

              {projectsError && (
                <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-rose-400/20 bg-rose-400/10 px-3.5 py-3 text-xs leading-5 text-rose-200">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {projectsError}
                </div>
              )}

              {projects.length === 0 && !projectsError ? (
                <p className="rounded-2xl border border-white/10 bg-bg/40 px-4 py-4 text-xs text-white/45">
                  No Overleaf projects were found on this account.
                </p>
              ) : (
                <div className="grid gap-3 md:grid-cols-2">
                  {projects.map((project) => {
                    const linked = applications.filter((app) => app.resume_project_id === project.project_id).length;
                    const isPulling = pullingId === project.project_id;
                    return (
                      <div key={project.project_id} className="flex items-center justify-between gap-4 rounded-2xl border border-stroke bg-bg/50 p-4">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-white">{project.name}</p>
                          <p className="mt-1 truncate text-[10px] uppercase tracking-[.14em] text-white/30">
                            {linked > 0 ? `Linked to ${linked} application${linked === 1 ? "" : "s"}` : `ID ${project.project_id}`}
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <button
                            type="button"
                            onClick={() => openNew(project.project_id)}
                            className="hidden rounded-full border border-white/10 px-3.5 py-2 text-[11px] text-white/60 transition hover:border-white/25 hover:text-white sm:inline-flex"
                          >
                            Use
                          </button>
                          <button
                            type="button"
                            onClick={() => void pullProject(project)}
                            disabled={pullingId !== null}
                            className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[.04] px-3.5 py-2 text-[11px] text-white/70 transition hover:border-[#89aacc]/50 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            {isPulling ? <Loader2 className="h-3 w-3 animate-spin" /> : <Download className="h-3 w-3" />}
                            {isPulling ? "Pulling…" : "Pull"}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {overleafNote && (
                <div
                  className={`mt-4 flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-xs leading-5 ${
                    overleafNote.tone === "success"
                      ? "border-emerald-300/20 bg-emerald-400/10 text-emerald-200"
                      : "border-rose-400/20 bg-rose-400/10 text-rose-200"
                  }`}
                >
                  {overleafNote.tone === "success" ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> : <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />}
                  <span className="break-words">{overleafNote.text}</span>
                </div>
              )}
            </>
          ) : (
            <div className="rounded-2xl border border-white/10 bg-bg/40 p-5">
              <p className="mb-2 text-sm font-medium text-white/85">
                {overleafStatus?.configured ? "Overleaf session needed" : "Overleaf MCP not connected yet"}
              </p>
              <p className="mb-4 max-w-2xl text-xs leading-6 text-muted">
                {overleafStatus?.message || "Overleaf integration is not configured."}
              </p>
              <div className="space-y-2 rounded-xl border border-white/10 bg-black/40 p-3.5 font-mono text-[11px] leading-5 text-white/60">
                <p className="text-white/35"># one-time setup inside overleaf-resume-master</p>
                <p>python -m venv .venv</p>
                <p>.venv\Scripts\python -m pip install -r requirements.txt</p>
                <p>.venv\Scripts\python -m playwright install chromium</p>
                <p className="text-white/35"># log in once (opens a browser window)</p>
                <p>{windowsLoginCmd}</p>
              </div>
              {projectsError && <p className="mt-3 text-xs text-rose-300">{projectsError}</p>}
            </div>
          )}
        </section>

        <p className="mt-10 text-center text-[10px] uppercase tracking-[.2em] text-white/20">
          Dhruv Goel · private job application tracker
        </p>
      </main>

      {modalOpen && (
        <ApplicationModal
          application={editing}
          projects={projects}
          presetProjectId={presetProjectId}
          onClose={() => {
            setModalOpen(false);
            setEditing(null);
            setPresetProjectId(undefined);
          }}
          onSaved={handleSaved}
        />
      )}

      {deleteTarget && (
        <DeleteConfirm
          application={deleteTarget}
          deleting={deleting}
          onCancel={() => setDeleteTarget(null)}
          onConfirm={() => void confirmDelete()}
        />
      )}

      {setupOpen && (
        <SetupModal
          onClose={() => setSetupOpen(false)}
          onOverleafChanged={refreshOverleaf}
        />
      )}

      {toast && (
        <div
          role="status"
          className={`fixed bottom-6 left-1/2 z-[220] flex max-w-[92vw] -translate-x-1/2 items-center gap-2.5 rounded-full border px-4 py-3 text-xs shadow-2xl backdrop-blur-xl ${
            toast.tone === "success"
              ? "border-emerald-300/20 bg-[#0d1a15]/95 text-emerald-200"
              : "border-rose-400/20 bg-[#1a0d10]/95 text-rose-200"
          }`}
        >
          {toast.tone === "success" ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <AlertTriangle className="h-4 w-4 shrink-0" />}
          <span>{toast.text}</span>
        </div>
      )}
    </div>
  );
}

// ─── Entry ───────────────────────────────────────────────────────────────────

export default function AdminPortal() {
  const [authState, setAuthState] = useState<"checking" | "guest" | "authenticated">("checking");
  const [email, setEmail] = useState("");

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const data = await apiRequest<{ authenticated: boolean; email: string | null }>("/api/auth/me");
        if (!active) return;
        if (data.authenticated && data.email) {
          setEmail(data.email);
          setAuthState("authenticated");
        } else {
          setAuthState("guest");
        }
      } catch {
        if (active) setAuthState("guest");
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  if (authState === "checking") {
    return (
      <div className="grid min-h-screen place-items-center bg-bg text-text-primary">
        <div className="flex flex-col items-center gap-4">
          <Loader2 className="h-6 w-6 animate-spin text-[#89aacc]" />
          <p className="text-[10px] uppercase tracking-[.3em] text-muted">Checking session…</p>
        </div>
      </div>
    );
  }

  if (authState === "guest") {
    return (
      <LoginScreen
        onSuccess={(adminEmail) => {
          setEmail(adminEmail);
          setAuthState("authenticated");
        }}
      />
    );
  }

  return (
    <Dashboard
      email={email}
      onLoggedOut={() => {
        setEmail("");
        setAuthState("guest");
      }}
    />
  );
}
