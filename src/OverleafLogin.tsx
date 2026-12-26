import { useCallback, useEffect, useRef, useState } from "react";
import type {
  KeyboardEvent as ReactKeyboardEvent,
  MouseEvent as ReactMouseEvent,
} from "react";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Loader2,
  RefreshCw,
  X,
} from "lucide-react";

type Snapshot = {
  connected: boolean;
  image?: string;
  url?: string;
  message?: string;
};

type ActionPayload = {
  type: string;
  x?: number;
  y?: number;
  text?: string;
  key?: string;
  dy?: number;
  capture?: boolean;
};

const REMOTE_KEYS = new Set([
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

async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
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
    const detail = (data as { detail?: unknown } | null)?.detail;
    throw new Error(typeof detail === "string" ? detail : `Request failed (${res.status}).`);
  }
  return data as T;
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return "Something went wrong. Please try again.";
}

export default function OverleafLogin() {
  const [phase, setPhase] = useState<"checking" | "starting" | "ready" | "connected" | "error">("checking");
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [error, setError] = useState("");
  const [connectedMessage, setConnectedMessage] = useState("");
  const [busy, setBusy] = useState(false);

  const connectedRef = useRef(false);
  const busyRef = useRef(false);
  const queueRef = useRef<ActionPayload[]>([]);
  const needsRefreshRef = useRef(false);
  const refreshTimerRef = useRef<number | null>(null);

  const clearRefreshTimer = useCallback(() => {
    if (refreshTimerRef.current !== null) {
      window.clearTimeout(refreshTimerRef.current);
      refreshTimerRef.current = null;
    }
  }, []);

  const applySnapshot = useCallback(
    (snap: Snapshot) => {
      if (snap.connected) {
        clearRefreshTimer();
        queueRef.current = [];
        needsRefreshRef.current = false;
        busyRef.current = false;
        connectedRef.current = true;
        setBusy(false);
        setSnapshot(null);
        setConnectedMessage(snap.message || "Signed in to Overleaf. Session saved.");
        setPhase("connected");
        return;
      }
      setSnapshot(snap);
    },
    [clearRefreshTimer],
  );

  const refreshFrame = useCallback(async () => {
    if (busyRef.current) return;
    try {
      const snap = await api<Snapshot>("/api/overleaf/browser/screenshot");
      applySnapshot(snap);
    } catch (err) {
      setError(errorMessage(err));
      setPhase("error");
    }
  }, [applySnapshot]);

  useEffect(() => {
    let active = true;
    const handlePageHide = () => {
      if (connectedRef.current) return;
      // Closing the tab should stop the server-side browser too. Use a
      // keepalive request because the page is unloading; this also avoids
      // React StrictMode's dev-only cleanup race during initial mount.
      void fetch("/api/overleaf/browser/close", {
        method: "POST",
        credentials: "include",
        keepalive: true,
      }).catch(() => undefined);
    };
    window.addEventListener("pagehide", handlePageHide);
    void (async () => {
      try {
        const me = await api<{ authenticated: boolean }>("/api/auth/me");
        if (!active) return;
        if (!me.authenticated) {
          setError("Your admin session has expired. Sign in again at /login, then reopen this tab.");
          setPhase("error");
          return;
        }
        setPhase("starting");
        const snap = await api<Snapshot>("/api/overleaf/browser/start?window=true", { method: "POST" });
        if (!active) return;
        if (snap.connected) {
          applySnapshot(snap);
        } else {
          setSnapshot(snap);
          setPhase("ready");
        }
      } catch (err) {
        if (!active) return;
        setError(errorMessage(err));
        setPhase("error");
      }
    })();

    return () => {
      active = false;
      window.removeEventListener("pagehide", handlePageHide);
      clearRefreshTimer();
      queueRef.current = [];
      busyRef.current = false;
    };
  }, [applySnapshot, clearRefreshTimer]);

  useEffect(() => {
    if (phase !== "ready") return;
    let active = true;
    const poll = async () => {
      if (!active || busyRef.current) return;
      try {
        const snap = await api<Snapshot>("/api/overleaf/browser/screenshot");
        if (active) applySnapshot(snap);
      } catch (err) {
        if (!active) return;
        setError(errorMessage(err));
        setPhase("error");
      }
    };
    const timer = window.setInterval(() => void poll(), 2500);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [phase, applySnapshot]);

  useEffect(() => {
    if (phase !== "connected") return;
    const timer = window.setTimeout(() => {
      if (window.opener) window.close();
    }, 900);
    return () => window.clearTimeout(timer);
  }, [phase]);

  const executeAction = async (payload: ActionPayload) => {
    const capture = payload.capture !== false;
    if (capture) {
      clearRefreshTimer();
      needsRefreshRef.current = false;
    }
    try {
      const result = await api<Snapshot | { ok: boolean }>("/api/overleaf/browser/action", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      if ("connected" in result) {
        applySnapshot(result);
      } else if (!capture) {
        needsRefreshRef.current = true;
      }
    } catch (err) {
      queueRef.current = [];
      needsRefreshRef.current = false;
      setError(errorMessage(err));
    }
  };

  const remoteAction = (payload: ActionPayload) => {
    if (phase !== "ready") return;
    queueRef.current.push(payload);
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError("");
    void (async () => {
      try {
        while (queueRef.current.length > 0 && phase === "ready" && !connectedRef.current) {
          const next = queueRef.current.shift();
          if (next) await executeAction(next);
        }
      } finally {
        busyRef.current = false;
        setBusy(false);
        if (needsRefreshRef.current) {
          needsRefreshRef.current = false;
          clearRefreshTimer();
          refreshTimerRef.current = window.setTimeout(() => {
            refreshTimerRef.current = null;
            void refreshFrame();
          }, 160);
        }
      }
    })();
  };

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLImageElement>) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "v") {
      event.preventDefault();
      void navigator.clipboard
        ?.readText()
        .then((text) => {
          if (text) remoteAction({ type: "text", text, capture: false });
        })
        .catch(() => setError("Clipboard access was blocked. Allow clipboard access or type the text instead."));
      return;
    }
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (REMOTE_KEYS.has(event.key)) {
      event.preventDefault();
      remoteAction({ type: "key", key: event.key });
    } else if (event.key.length === 1) {
      event.preventDefault();
      remoteAction({ type: "text", text: event.key, capture: false });
    }
  };

  const handleClick = (event: ReactMouseEvent<HTMLImageElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const x = (event.clientX - rect.left) / rect.width;
    const y = (event.clientY - rect.top) / rect.height;
    event.currentTarget.focus();
    remoteAction({ type: "click", x, y });
  };

  const closeWindow = async () => {
    try {
      await api("/api/overleaf/browser/close", { method: "POST" });
    } catch {
      // pagehide also cleans up the server-side browser while unloading.
    }
    window.close();
    if (!window.closed) window.location.href = "/login";
  };

  return (
    <div className="relative min-h-screen overflow-hidden bg-[#0b0b0d] text-white">
      <div className="accent-gradient pointer-events-none absolute -right-40 top-[-12rem] h-[32rem] w-[32rem] rounded-full opacity-[.08] blur-[150px]" />
      <div className="relative mx-auto flex min-h-screen w-full max-w-[1400px] flex-col px-5 py-5 md:px-8">
        <header className="mb-5 flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-[10px] uppercase tracking-[.3em] text-white/40">Overleaf sign-in</p>
            <h1 className="mt-1.5 text-2xl font-light tracking-[-.03em] md:text-3xl">
              Sign in to <span className="font-display italic">Overleaf.</span>
            </h1>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {phase === "ready" && (
              <span className="inline-flex items-center gap-2 rounded-full border border-sky-300/20 bg-sky-400/10 px-3 py-1.5 text-[10px] uppercase tracking-[.14em] text-sky-200">
                {busy ? <Loader2 className="h-3 w-3 animate-spin" /> : <span className="h-1.5 w-1.5 rounded-full bg-sky-300" />}
                Live browser
              </span>
            )}
            <button
              type="button"
              onClick={() => remoteAction({ type: "reload" })}
              disabled={phase !== "ready" || busy}
              className="inline-flex items-center gap-2 rounded-full border border-white/10 px-4 py-2 text-xs text-white/60 transition hover:border-white/25 hover:text-white disabled:cursor-not-allowed disabled:opacity-35"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Reload
            </button>
            <button
              type="button"
              onClick={() => void closeWindow()}
              className="inline-flex items-center gap-2 rounded-full border border-white/10 px-4 py-2 text-xs text-white/60 transition hover:border-white/25 hover:text-white"
            >
              <X className="h-3.5 w-3.5" /> Close tab
            </button>
          </div>
        </header>

        {phase === "checking" || phase === "starting" ? (
          <div className="grid flex-1 place-items-center">
            <div className="flex flex-col items-center gap-3 rounded-3xl border border-white/10 bg-white/[.03] px-8 py-10 text-center">
              <Loader2 className="h-6 w-6 animate-spin text-[#a0cfff]" />
              <p className="text-sm text-white/70">
                {phase === "checking" ? "Checking your admin session…" : "Opening the Overleaf sign-in browser…"}
              </p>
              <p className="max-w-sm text-xs leading-5 text-white/35">
                This can take a few seconds while the server starts Chromium and loads overleaf.com.
              </p>
            </div>
          </div>
        ) : phase === "error" ? (
          <div className="mx-auto my-auto w-full max-w-2xl rounded-3xl border border-rose-400/20 bg-rose-400/[.07] p-6 md:p-8">
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-300" />
              <div className="min-w-0">
                <h2 className="text-lg font-medium text-rose-100">Could not open the Overleaf sign-in browser</h2>
                <p className="mt-2 whitespace-pre-wrap break-words text-xs leading-5 text-rose-200/80">{error}</p>
              </div>
            </div>
            <div className="mt-5 flex flex-wrap items-center gap-2">
              <a
                href="/login"
                className="inline-flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-xs font-medium text-black transition hover:scale-[1.03]"
              >
                <ArrowLeft className="h-3.5 w-3.5" /> Back to admin
              </a>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="rounded-full border border-white/10 px-5 py-2.5 text-xs text-white/65 transition hover:border-white/25 hover:text-white"
              >
                Try again
              </button>
            </div>
          </div>
        ) : phase === "connected" ? (
          <div className="mx-auto my-auto w-full max-w-2xl rounded-3xl border border-emerald-300/20 bg-emerald-400/[.07] p-6 text-center md:p-8">
            <CheckCircle2 className="mx-auto h-8 w-8 text-emerald-300" />
            <h2 className="mt-3 text-2xl font-light tracking-[-.03em]">Overleaf is connected.</h2>
            <p className="mt-2 text-sm leading-6 text-emerald-100/70">{connectedMessage}</p>
            <p className="mt-1 text-xs text-white/35">
              Your session is saved on the server. This tab closes automatically when possible — you can also return to the admin dashboard.
            </p>
            <a
              href="/login"
              className="mt-5 inline-flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-xs font-medium text-black transition hover:scale-[1.03]"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Back to admin
            </a>
          </div>
        ) : (
          <>
            <p className="mb-3 max-w-3xl text-xs leading-5 text-white/45">
              This is a live browser running on the server. Click a field, then type or press{" "}
              <kbd className="rounded bg-white/10 px-1 text-white/70">Ctrl+V</kbd> to paste.{" "}
              <kbd className="rounded bg-white/10 px-1 text-white/70">Tab</kbd> moves to the next field and{" "}
              <kbd className="rounded bg-white/10 px-1 text-white/70">Enter</kbd> submits. Your Overleaf session is
              saved automatically once you reach your projects.
            </p>

            {error && (
              <div
                role="alert"
                className="mb-3 flex items-start gap-2.5 rounded-2xl border border-rose-400/20 bg-rose-400/10 px-4 py-3 text-xs leading-5 text-rose-200"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span className="whitespace-pre-wrap break-words">{error}</span>
              </div>
            )}

            <div className="flex flex-1 flex-col items-center justify-center">
              <div className="relative w-full rounded-2xl border border-white/10 bg-black/50 p-2.5 shadow-[0_30px_90px_rgba(0,0,0,.55)] md:p-3">
                <div className="flex min-h-[320px] items-center justify-center overflow-hidden rounded-xl bg-white/[.04]">
                  {snapshot?.image ? (
                    <img
                      src={`data:image/jpeg;base64,${snapshot.image}`}
                      alt="Overleaf sign-in page"
                      tabIndex={0}
                      draggable={false}
                      onKeyDown={handleKeyDown}
                      onClick={handleClick}
                      onPaste={(event) => {
                        const text = event.clipboardData.getData("text");
                        if (text) {
                          event.preventDefault();
                          remoteAction({ type: "text", text, capture: false });
                        }
                      }}
                      className="mx-auto block max-h-[calc(100vh-250px)] w-auto max-w-full cursor-crosshair select-none rounded-lg outline-none ring-sky-300/50 focus:ring-2"
                    />
                  ) : (
                    <span className="inline-flex items-center gap-2 py-12 text-xs text-white/40">
                      <Loader2 className="h-4 w-4 animate-spin" /> Loading Overleaf sign-in page…
                    </span>
                  )}
                </div>
                {busy && snapshot?.image && (
                  <div className="pointer-events-none absolute inset-2.5 grid place-items-center rounded-xl bg-black/10 md:inset-3">
                    <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-black/70 px-3 py-1.5 text-[10px] text-white/70">
                      <Loader2 className="h-3 w-3 animate-spin" /> Working…
                    </span>
                  </div>
                )}
              </div>
              <p className="mt-3 w-full truncate font-mono text-[10px] text-white/30" title={snapshot?.url}>
                {snapshot?.url || "Loading overleaf.com…"}
              </p>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
