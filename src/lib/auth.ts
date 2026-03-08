import { UserRole, UserSession } from "@/types/domain";

const SESSION_KEY = "pg_session";
const SESSION_META_KEY = "pg_session_meta";
const DEFAULT_TIMEOUT_MINUTES_BY_ROLE: Record<UserRole, number> = {
  client: Number(process.env.NEXT_PUBLIC_SESSION_TIMEOUT_CLIENT_MINUTES ?? 8),
  groomer: Number(process.env.NEXT_PUBLIC_SESSION_TIMEOUT_GROOMER_MINUTES ?? 8),
  reporter: Number(process.env.NEXT_PUBLIC_SESSION_TIMEOUT_REPORTER_MINUTES ?? 8),
  admin: Number(process.env.NEXT_PUBLIC_SESSION_TIMEOUT_ADMIN_MINUTES ?? 10),
};
const SESSION_WARNING_MS = 5 * 60 * 1000;

type SessionMeta = {
  expiresAt: number;
  warningShown?: boolean;
  role: UserRole;
};

function getRoleTimeoutMs(role: UserRole): number {
  const minutes = DEFAULT_TIMEOUT_MINUTES_BY_ROLE[role];
  if (!Number.isFinite(minutes) || minutes <= 0) {
    return 10 * 60 * 1000;
  }
  return minutes * 60 * 1000;
}

function readSessionMeta(): SessionMeta | null {
  if (typeof window === "undefined") {
    return null;
  }
  const raw = localStorage.getItem(SESSION_META_KEY);
  if (!raw) {
    return null;
  }
  try {
    return JSON.parse(raw) as SessionMeta;
  } catch {
    return null;
  }
}

function writeSessionMeta(meta: SessionMeta) {
  if (typeof window === "undefined") {
    return;
  }
  localStorage.setItem(SESSION_META_KEY, JSON.stringify(meta));
}

function isSessionExpired(meta: SessionMeta | null): boolean {
  if (!meta?.expiresAt) {
    return true;
  }
  return Date.now() >= meta.expiresAt;
}

export function refreshSessionExpiry() {
  const session = getSession();
  if (!session) {
    return;
  }
  const meta = readSessionMeta();
  if (!meta) {
    return;
  }
  writeSessionMeta({ expiresAt: Date.now() + getRoleTimeoutMs(session.role), warningShown: false, role: session.role });
}

export function saveSession(session: UserSession) {
  if (typeof window === "undefined") {
    return;
  }
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  writeSessionMeta({ expiresAt: Date.now() + getRoleTimeoutMs(session.role), warningShown: false, role: session.role });
}

export function getSession(): UserSession | null {
  if (typeof window === "undefined") {
    return null;
  }
  const raw = localStorage.getItem(SESSION_KEY);
  if (!raw) {
    return null;
  }
  const meta = readSessionMeta();
  if (isSessionExpired(meta)) {
    clearSession();
    return null;
  }
  try {
    return JSON.parse(raw) as UserSession;
  } catch {
    return null;
  }
}

export function clearSession() {
  if (typeof window === "undefined") {
    return;
  }
  localStorage.removeItem(SESSION_KEY);
  localStorage.removeItem(SESSION_META_KEY);
}

export function startSessionMonitor(params: {
  onExpiring?: (payload: { secondsLeft: number; stayActive: () => void }) => void;
  onExpired: () => void;
}) {
  if (typeof window === "undefined") {
    return () => {};
  }

  let throttleUntil = 0;

  const markActivity = () => {
    const now = Date.now();
    if (now < throttleUntil) {
      return;
    }
    throttleUntil = now + 30 * 1000;
    refreshSessionExpiry();
  };

  const events: Array<keyof WindowEventMap> = ["click", "keydown", "mousemove", "scroll", "touchstart"];
  events.forEach((eventName) => window.addEventListener(eventName, markActivity, { passive: true }));

  const timer = window.setInterval(() => {
    const meta = readSessionMeta();
    if (!meta || isSessionExpired(meta)) {
      clearSession();
      params.onExpired();
      return;
    }
    const secondsLeft = Math.max(0, Math.floor((meta.expiresAt - Date.now()) / 1000));
    if (secondsLeft <= SESSION_WARNING_MS / 1000 && !meta.warningShown) {
      writeSessionMeta({ ...meta, warningShown: true });
      params.onExpiring?.({ secondsLeft, stayActive: refreshSessionExpiry });
    }
  }, 15000);

  return () => {
    window.clearInterval(timer);
    events.forEach((eventName) => window.removeEventListener(eventName, markActivity));
  };
}

export function getDashboardPathByRole(role: UserRole) {
  if (role === "client") {
    return "/client/dashboard";
  }
  if (role === "groomer") {
    return "/groomer/dashboard";
  }
  return "/admin/dashboard";
}
