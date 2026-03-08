"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";

import { clearSession, getSession, startSessionMonitor } from "@/lib/auth";
import { apiRequest } from "@/lib/api-client";
import { useLanguage } from "@/i18n/language-provider";
import { connectRealtime, playNotificationSound } from "@/lib/realtime";
import {
  AdminConversationListItem,
  AdminCustomerDetail,
  AdminCustomerListItem,
  AdminGroomerDetail,
  AdminGroomerListItem,
  Appointment,
  PaginatedResponse,
  UserSession,
} from "@/types/domain";

type AdminKPIResponse = {
  total_users: number;
  total_groomers_approved: number;
  total_appointments: number;
  total_payments_captured: number;
};

type AdminOverviewResponse = {
  timeframe: string;
  start_date: string;
  end_date: string;
  total_users: number;
  total_groomers_approved: number;
  total_appointments: number;
  total_payments_captured: number;
  trend: Array<{ date: string; appointments: number; reviews: number; new_users: number }>;
  appointment_status_breakdown: Array<{ status: string; count: number }>;
};

type AppView = "dashboard" | "groomers" | "customers" | "appointments" | "chats";
type CardsMode = "cards" | "list";
const PENDING_MARKS_STORAGE_KEY = "admin_pending_marks";

const SERVICE_LABELS: Record<string, { en: string; es: string }> = {
  bath_dry: { en: "Bath and Dry", es: "Baño y secado" },
  trim: { en: "Trim and Style", es: "Corte y estilo" },
  deshedding: { en: "Deshedding", es: "Deslanado" },
  ears: { en: "Ear Cleaning", es: "Limpieza de oídos" },
  nails: { en: "Nail Care", es: "Corte de uñas" },
};

function isPendingApplicationStatus(status: string | null | undefined): boolean {
  return ["submitted", "in_review", "needs_changes"].includes((status ?? "").toLowerCase());
}

function getApplicationStatusLabel(locale: "en" | "es", status: string | null | undefined): string {
  const value = (status ?? "").toLowerCase();
  const labels: Record<string, { en: string; es: string }> = {
    submitted: { en: "Pending", es: "Pendiente" },
    in_review: { en: "In review", es: "En revisión" },
    needs_changes: { en: "Needs changes", es: "Requiere cambios" },
    approved: { en: "Approved", es: "Aprobado" },
    rejected: { en: "Rejected", es: "Rechazado" },
    suspended: { en: "Suspended", es: "Suspendido" },
    draft: { en: "Draft", es: "Borrador" },
  };
  return labels[value]?.[locale] ?? (status || "-");
}

export default function AdminDashboardPage() {
  const router = useRouter();
  const { locale, t } = useLanguage();
  const [session, setSession] = useState<UserSession | null>(null);
  const [sessionReady, setSessionReady] = useState(false);
  const [summary, setSummary] = useState<AdminKPIResponse | null>(null);
  const [overview, setOverview] = useState<AdminOverviewResponse | null>(null);
  const [view, setView] = useState<AppView>("dashboard");
  const [mode, setMode] = useState<CardsMode>("cards");
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [groomers, setGroomers] = useState<PaginatedResponse<AdminGroomerListItem> | null>(null);
  const [customers, setCustomers] = useState<PaginatedResponse<AdminCustomerListItem> | null>(null);
  const [appointments, setAppointments] = useState<PaginatedResponse<Appointment> | null>(null);
  const [chats, setChats] = useState<PaginatedResponse<AdminConversationListItem> | null>(null);
  const [selectedGroomer, setSelectedGroomer] = useState<AdminGroomerDetail | null>(null);
  const [selectedCustomer, setSelectedCustomer] = useState<AdminCustomerDetail | null>(null);
  const [reviewStatus, setReviewStatus] = useState("approved");
  const [reviewNotes, setReviewNotes] = useState("");
  const [reviewLoading, setReviewLoading] = useState(false);
  const [selectedConversationId, setSelectedConversationId] = useState<string | null>(null);
  const [chatMessages, setChatMessages] = useState<PaginatedResponse<{ id: string; sender_id: string; sender_name?: string | null; sender_photo_url?: string | null; body: string; attachment_type: string; attachment_url?: string | null; created_at: string }> | null>(null);
  const [pendingMarkedIds, setPendingMarkedIds] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [timeframe, setTimeframe] = useState("today");
  const [rangeStart, setRangeStart] = useState("");
  const [rangeEnd, setRangeEnd] = useState("");
  const [previewImageUrl, setPreviewImageUrl] = useState<string | null>(null);
  const [sessionToast, setSessionToast] = useState<{ message: string; actionLabel: string; onAction: () => void } | null>(null);

  const section = t("adminDashboard") as {
    title: string;
    subtitle: string;
    miniStats: Array<{ value: string; label: string }>;
  };

  const menuItems = useMemo(
    () => [
      { key: "dashboard", label: locale === "es" ? "Dashboard" : "Dashboard" },
      { key: "groomers", label: locale === "es" ? "Groomers" : "Groomers" },
      { key: "customers", label: locale === "es" ? "Clientes" : "Customers" },
      { key: "appointments", label: locale === "es" ? "Citas" : "Appointments" },
      { key: "chats", label: locale === "es" ? "Chats" : "Chats" },
    ] as Array<{ key: AppView; label: string }>,
    [locale],
  );

  const pendingMarksStorageKey = useMemo(
    () => `${PENDING_MARKS_STORAGE_KEY}_${session?.id ?? "anon"}`,
    [session?.id],
  );

  const persistPendingMarks = useCallback(
    (ids: string[]) => {
      if (typeof window === "undefined") {
        return;
      }
      window.localStorage.setItem(pendingMarksStorageKey, JSON.stringify(ids));
    },
    [pendingMarksStorageKey],
  );

  const addPendingMark = useCallback(
    (groomerId: string) => {
      setPendingMarkedIds((previous) => {
        if (previous.includes(groomerId)) {
          return previous;
        }
        const next = [...previous, groomerId];
        persistPendingMarks(next);
        return next;
      });
    },
    [persistPendingMarks],
  );

  const removePendingMark = useCallback(
    (groomerId: string) => {
      setPendingMarkedIds((previous) => {
        if (!previous.includes(groomerId)) {
          return previous;
        }
        const next = previous.filter((id) => id !== groomerId);
        persistPendingMarks(next);
        return next;
      });
    },
    [persistPendingMarks],
  );

  const fetchKpis = useCallback(async (activeSession: UserSession) => {
    const kpis = await apiRequest<AdminKPIResponse>("/admin/reports/kpis", { token: activeSession.token });
    setSummary(kpis);
  }, []);

  const fetchOverview = useCallback(async (activeSession: UserSession) => {
    const query = new URLSearchParams({ timeframe });
    if (timeframe === "custom" && rangeStart && rangeEnd) {
      query.set("start_date", rangeStart);
      query.set("end_date", rangeEnd);
    }
    const data = await apiRequest<AdminOverviewResponse>(`/admin/reports/overview?${query.toString()}`, {
      token: activeSession.token,
    });
    setOverview(data);
  }, [rangeEnd, rangeStart, timeframe]);

  const fetchCurrentView = useCallback(async (activeSession: UserSession) => {
    if (view === "groomers") {
      const data = await apiRequest<PaginatedResponse<AdminGroomerListItem>>(
        `/admin/groomers?page=${page}&page_size=20${search.trim() ? `&search=${encodeURIComponent(search.trim())}` : ""}`,
        { token: activeSession.token },
      );
      setGroomers(data);
      return;
    }
    if (view === "customers") {
      const data = await apiRequest<PaginatedResponse<AdminCustomerListItem>>(
        `/admin/customers?page=${page}&page_size=20${search.trim() ? `&search=${encodeURIComponent(search.trim())}` : ""}`,
        { token: activeSession.token },
      );
      setCustomers(data);
      return;
    }
    if (view === "appointments") {
      const data = await apiRequest<PaginatedResponse<Appointment>>(`/admin/appointments?page=${page}&page_size=20`, {
        token: activeSession.token,
      });
      setAppointments(data);
      return;
    }
    if (view === "chats") {
      const data = await apiRequest<PaginatedResponse<AdminConversationListItem>>(`/admin/chats?page=${page}&page_size=20`, {
        token: activeSession.token,
      });
      setChats(data);
      return;
    }
  }, [page, search, view]);

  useEffect(() => {
    queueMicrotask(() => {
      setSession(getSession());
      setSessionReady(true);
    });
  }, []);

  useEffect(() => {
    if (!sessionReady) {
      return;
    }
    if (!session) {
      router.push("/login");
      return;
    }
    if (session.role !== "admin" && session.role !== "reporter") {
      router.push("/");
      return;
    }

    const timer = window.setTimeout(() => {
      setError(null);
      fetchKpis(session)
        .then(() => fetchOverview(session))
        .then(() => fetchCurrentView(session))
        .catch((requestError) => {
          const message = requestError instanceof Error ? requestError.message : "Failed to load admin view";
          setError(message);
        });
    }, 0);
    return () => window.clearTimeout(timer);
  }, [fetchCurrentView, fetchKpis, fetchOverview, router, session, page, sessionReady, view]);

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }
    if (!session?.id) {
      setPendingMarkedIds([]);
      return;
    }
    try {
      const raw = window.localStorage.getItem(pendingMarksStorageKey);
      setPendingMarkedIds(raw ? (JSON.parse(raw) as string[]) : []);
    } catch {
      setPendingMarkedIds([]);
    }
  }, [pendingMarksStorageKey, session?.id]);

  useEffect(() => {
    if (!groomers) {
      return;
    }
    const pendingIds = new Set(
      groomers.items
        .filter((item) => isPendingApplicationStatus(item.application_status))
        .map((item) => item.id),
    );
    setPendingMarkedIds((previous) => {
      const next = previous.filter((id) => pendingIds.has(id));
      if (next.length === previous.length) {
        return previous;
      }
      persistPendingMarks(next);
      return next;
    });
  }, [groomers, persistPendingMarks]);

  useEffect(() => {
    if (!session) {
      return;
    }
    return startSessionMonitor({
      onExpiring: ({ secondsLeft, stayActive }) => {
        const minutes = Math.max(1, Math.ceil(secondsLeft / 60));
        setSessionToast({
          message:
            locale === "es"
              ? `Tu sesión vence en aproximadamente ${minutes} minuto(s) por inactividad.`
              : `Your session will expire in about ${minutes} minute(s) due to inactivity.`,
          actionLabel: locale === "es" ? "Seguir activo" : "Stay active",
          onAction: () => {
            stayActive();
            setSessionToast(null);
          },
        });
      },
      onExpired: () => {
        setSessionToast(null);
        router.push("/login");
      },
    });
  }, [locale, router, session]);

  useEffect(() => {
    if (!session) {
      return;
    }
    const disconnect = connectRealtime(session, (event) => {
      if (event.type === "new_groomer_application") {
        const groomerId = String(event.groomer_id ?? "");
        if (groomerId) {
          addPendingMark(groomerId);
        }
        playNotificationSound();
      }
    });
    return () => disconnect();
  }, [addPendingMark, session]);

  const fetchGroomerDetail = async (groomerId: string) => {
    if (!session) {
      return;
    }
    const data = await apiRequest<AdminGroomerDetail>(`/admin/groomers/${groomerId}`, { token: session.token });
    removePendingMark(groomerId);
    setSelectedGroomer(data);
  };

  const fetchCustomerDetail = async (customerId: string) => {
    if (!session) {
      return;
    }
    const data = await apiRequest<AdminCustomerDetail>(`/admin/customers/${customerId}`, { token: session.token });
    setSelectedCustomer(data);
  };

  const fetchConversationMessages = async (conversationId: string) => {
    if (!session) {
      return;
    }
    const data = await apiRequest<PaginatedResponse<{ id: string; sender_id: string; sender_name?: string | null; sender_photo_url?: string | null; body: string; attachment_type: string; attachment_url?: string | null; created_at: string }>>(
      `/admin/chats/${conversationId}/messages?page=1&page_size=50`,
      { token: session.token },
    );
    setSelectedConversationId(conversationId);
    setChatMessages(data);
  };

  const submitGroomerReview = async () => {
    if (!session || session.role !== "admin" || !selectedGroomer?.application_id) {
      return;
    }
    setError(null);
    setSuccess(null);
    setReviewLoading(true);
    try {
      await apiRequest(`/admin/groomer-applications/${selectedGroomer.application_id}/review`, {
        method: "POST",
        token: session.token,
        body: {
          status: reviewStatus,
          review_notes:
            reviewNotes.trim() ||
            (locale === "es"
              ? "Decisión registrada por administrador"
              : "Decision recorded by admin"),
        },
      });
      removePendingMark(selectedGroomer.id);
      await fetchGroomerDetail(selectedGroomer.id);
      await fetchCurrentView(session);
      setSuccess(locale === "es" ? "Decisión guardada correctamente" : "Review decision saved successfully");
    } catch (requestError) {
      const message = requestError instanceof Error ? requestError.message : "Review decision failed";
      setError(message);
    } finally {
      setReviewLoading(false);
    }
  };

  const stats = [
    { value: String(overview?.total_users ?? summary?.total_users ?? 0), label: section.miniStats[0].label },
    { value: String(overview?.total_groomers_approved ?? summary?.total_groomers_approved ?? 0), label: section.miniStats[1].label },
    { value: String(overview?.total_appointments ?? summary?.total_appointments ?? 0), label: section.miniStats[2].label },
  ];

  const maxTrendValue = Math.max(
    1,
    ...((overview?.trend ?? []).map((item) => Math.max(item.appointments, item.reviews, item.new_users))),
  );

  const formatDateTime = useCallback(
    (value: string) =>
      new Intl.DateTimeFormat(locale === "es" ? "es-DO" : "en-US", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "UTC",
      }).format(new Date(value)),
    [locale],
  );

  const renderGroomerView = () => {
    if (!groomers) {
      return null;
    }

    const pendingItems = groomers.items.filter((item) => isPendingApplicationStatus(item.application_status));
    const approvedItems = groomers.items.filter((item) => (item.application_status ?? "").toLowerCase() === "approved");
    const otherItems = groomers.items.filter(
      (item) => !isPendingApplicationStatus(item.application_status) && (item.application_status ?? "").toLowerCase() !== "approved",
    );

    const renderGroomerCollection = (items: AdminGroomerListItem[], emptyMessage: string) => {
      if (items.length === 0) {
        return <p className="text-sm text-[var(--muted)]">{emptyMessage}</p>;
      }

      if (mode === "cards") {
        return (
          <div className="grid gap-3 md:grid-cols-2">
            {items.map((item) => {
              const isMarked = pendingMarkedIds.includes(item.id) && isPendingApplicationStatus(item.application_status);
              return (
                <button
                  className={`card w-full p-3 text-left transition ${selectedGroomer?.id === item.id ? "ring-2 ring-[var(--brand)]" : ""}`}
                  key={item.id}
                  type="button"
                  onClick={() => fetchGroomerDetail(item.id)}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="avatar-chip">
                        {item.profile_photo_url ? (
                          <Image alt={item.full_name} className="h-full w-full object-cover" height={28} src={item.profile_photo_url} unoptimized width={28} />
                        ) : (
                          item.full_name.slice(0, 1).toUpperCase()
                        )}
                      </span>
                      <p className="font-semibold">{item.full_name}</p>
                    </div>
                    {isMarked ? <span className="badge !text-red-700 !border-red-300">{locale === "es" ? "Nuevo" : "New"}</span> : null}
                  </div>
                  <p className="mt-1 text-xs text-[var(--muted)]">{item.email}</p>
                  <p className="text-xs text-[var(--muted)]">{getApplicationStatusLabel(locale, item.application_status)} · {item.city ?? "-"}</p>
                  <p className="text-xs text-[var(--muted)]">{locale === "es" ? "Calificación" : "Rating"} {item.average_rating.toFixed(1)} ({item.total_reviews})</p>
                </button>
              );
            })}
          </div>
        );
      }

      return (
        <div className="space-y-2">
          {items.map((item) => {
            const isMarked = pendingMarkedIds.includes(item.id) && isPendingApplicationStatus(item.application_status);
            return (
              <button
                className={`w-full rounded-xl border border-[color-mix(in_srgb,var(--foreground)_12%,transparent)] bg-[color-mix(in_srgb,var(--surface)_95%,white)] p-3 text-left transition ${selectedGroomer?.id === item.id ? "ring-2 ring-[var(--brand)]" : ""}`}
                key={item.id}
                type="button"
                onClick={() => fetchGroomerDetail(item.id)}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-semibold">{item.full_name}</p>
                  <div className="flex items-center gap-2 text-xs">
                    <span className="badge">{getApplicationStatusLabel(locale, item.application_status)}</span>
                    {isMarked ? <span className="badge !text-red-700 !border-red-300">{locale === "es" ? "Nuevo" : "New"}</span> : null}
                  </div>
                </div>
                <p className="mt-1 text-xs text-[var(--muted)]">{item.email} · {item.city ?? "-"} · {locale === "es" ? "Calificación" : "Rating"} {item.average_rating.toFixed(1)}</p>
              </button>
            );
          })}
        </div>
      );
    };

    return (
      <section className="grid gap-4 lg:grid-cols-[1.2fr_1fr]">
        <article className="card p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xl font-semibold">{locale === "es" ? "Groomers del sistema" : "System groomers"}</h2>
            <div className="flex gap-2">
              <button
                className={`landing-button-secondary text-xs ${mode === "cards" ? "bg-[var(--brand)] text-white" : ""}`}
                type="button"
                onClick={() => setMode("cards")}
              >
                {locale === "es" ? "Tarjetas" : "Cards"}
              </button>
              <button
                className={`landing-button-secondary text-xs ${mode === "list" ? "bg-[var(--brand)] text-white" : ""}`}
                type="button"
                onClick={() => setMode("list")}
              >
                {locale === "es" ? "Lista" : "List"}
              </button>
            </div>
          </div>
          <div className="mt-3 flex gap-2">
            <input className="field" placeholder={locale === "es" ? "Buscar nombre o correo" : "Search by name or email"} value={search} onChange={(event) => setSearch(event.target.value)} />
            <button className="action-primary" type="button" onClick={() => session && fetchCurrentView(session)}>{locale === "es" ? "Buscar" : "Go"}</button>
          </div>
          <div className="mt-4 space-y-4">
            <div>
              <h4 className="mb-2 text-sm font-semibold text-[var(--brand)]">{locale === "es" ? `Pendientes (${pendingItems.length})` : `Pending (${pendingItems.length})`}</h4>
              {renderGroomerCollection(pendingItems, locale === "es" ? "No hay groomers pendientes" : "No pending groomers")}
            </div>
            <div>
              <h4 className="mb-2 text-sm font-semibold text-emerald-700">{locale === "es" ? `Aprobados (${approvedItems.length})` : `Approved (${approvedItems.length})`}</h4>
              {renderGroomerCollection(approvedItems, locale === "es" ? "No hay groomers aprobados" : "No approved groomers")}
            </div>
            <div>
              <h4 className="mb-2 text-sm font-semibold text-[var(--muted)]">{locale === "es" ? `Otros estados (${otherItems.length})` : `Other statuses (${otherItems.length})`}</h4>
              {renderGroomerCollection(otherItems, locale === "es" ? "No hay groomers en otros estados" : "No groomers in other statuses")}
            </div>
          </div>
          <div className="mt-4 flex items-center justify-between text-sm">
            <span>{groomers.total} {locale === "es" ? "total" : "total"}</span>
            <div className="flex gap-2">
              <button className="landing-button-secondary text-xs" type="button" onClick={() => setPage((prev) => Math.max(1, prev - 1))}>{locale === "es" ? "Anterior" : "Prev"}</button>
              <button className="landing-button-secondary text-xs" type="button" onClick={() => setPage((prev) => prev + 1)}>{locale === "es" ? "Siguiente" : "Next"}</button>
            </div>
          </div>
        </article>
        <article className="card p-5">
          <h3 className="text-lg font-semibold">{locale === "es" ? "Detalle completo" : "Full profile"}</h3>
          {selectedGroomer ? (
            <div className="mt-3 space-y-2 text-sm">
              <p className="flex items-center gap-2"><span className="avatar-chip">{selectedGroomer.profile_photo_url ? <Image alt={selectedGroomer.full_name} className="h-full w-full object-cover" height={28} src={selectedGroomer.profile_photo_url} unoptimized width={28} /> : selectedGroomer.full_name.slice(0, 1).toUpperCase()}</span><strong>{selectedGroomer.full_name}</strong> · {selectedGroomer.email}</p>
               <p>{locale === "es" ? "Estado" : "Status"}: {getApplicationStatusLabel(locale, selectedGroomer.application_status)}</p>
               <p>{locale === "es" ? "Aprobaciones" : "Approvals"}: {selectedGroomer.approval_count ?? 0}</p>
               <p>{selectedGroomer.city ?? "-"} · {selectedGroomer.base_address ?? "-"}</p>
              <p>{locale === "es" ? "Servicios y precios" : "Services and pricing"}: {selectedGroomer.service_pricing.map((item) => `${SERVICE_LABELS[item.service_code]?.[locale] ?? item.service_code} RD$${item.price}`).join(" · ") || "-"}</p>
              <p>{locale === "es" ? "Citas" : "Appointments"}: {selectedGroomer.appointments.length}</p>
              <p>{locale === "es" ? "Reseñas" : "Reviews"}: {selectedGroomer.reviews.length}</p>
              <p>{locale === "es" ? "Chats" : "Chats"}: {selectedGroomer.conversations.length}</p>
              <p>{locale === "es" ? "Promedio de rating" : "Average rating"}: {selectedGroomer.average_rating.toFixed(2)} ({selectedGroomer.total_reviews})</p>
              {selectedGroomer.application_photo_urls.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {selectedGroomer.application_photo_urls.map((url) => (
                    <button className="rounded-lg" key={url} type="button" onClick={() => setPreviewImageUrl(url)}>
                      <Image alt="Application" className="h-16 w-16 rounded-lg object-cover" height={64} src={url} unoptimized width={64} />
                    </button>
                  ))}
                </div>
              ) : null}
              {session?.role === "admin" && selectedGroomer.application_id ? (
                <div className="mt-3 grid gap-2">
                  <select className="field" value={reviewStatus} onChange={(event) => setReviewStatus(event.target.value)}>
                    <option value="approved">{locale === "es" ? "Aprobar" : "approved"}</option>
                    <option value="needs_changes">{locale === "es" ? "Solicitar cambios" : "needs_changes"}</option>
                    <option value="rejected">{locale === "es" ? "Rechazar" : "rejected"}</option>
                    <option value="suspended">{locale === "es" ? "Suspender" : "suspended"}</option>
                  </select>
                  <input className="field" value={reviewNotes} onChange={(event) => setReviewNotes(event.target.value)} placeholder={locale === "es" ? "Notas de revisión" : "Review notes"} />
                  <button className="action-primary" type="button" onClick={submitGroomerReview} disabled={reviewLoading}>
                    {reviewLoading ? "..." : locale === "es" ? "Guardar decisión" : "Submit review decision"}
                  </button>
                </div>
              ) : null}
              {isPendingApplicationStatus(selectedGroomer.application_status) ? (
                <button className="landing-button-secondary text-xs" type="button" onClick={() => addPendingMark(selectedGroomer.id)}>
                  {locale === "es" ? "Marcar para revisar luego" : "Mark for later review"}
                </button>
              ) : null}
              {selectedGroomer.change_history && selectedGroomer.change_history.length > 0 ? (
                <div className="mt-3">
                  <p className="text-sm font-semibold">{locale === "es" ? "Historial de cambios" : "Change history"}</p>
                  <div className="mt-2 max-h-40 space-y-2 overflow-auto text-xs text-[var(--muted)]">
                    {selectedGroomer.change_history.slice().reverse().map((entry, index) => (
                      <p key={`${index}_${String(entry.updated_at ?? "")}`}>{String(entry.updated_at ?? "-")} · {String(entry.type ?? "update")}</p>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          ) : (
            <p className="mt-3 text-sm text-[var(--muted)]">{locale === "es" ? "Selecciona un groomer" : "Select a groomer"}</p>
          )}
        </article>
      </section>
    );
  };

  const renderCustomerView = () => {
    if (!customers) {
      return null;
    }
    return (
      <section className="grid gap-4 lg:grid-cols-[1.2fr_1fr]">
        <article className="card p-5">
          <h2 className="text-xl font-semibold">{locale === "es" ? "Clientes del sistema" : "System customers"}</h2>
          <div className="mt-3 flex gap-2">
            <input className="field" placeholder={locale === "es" ? "Buscar nombre o correo" : "Search by name or email"} value={search} onChange={(event) => setSearch(event.target.value)} />
             <button className="action-primary" type="button" onClick={() => session && fetchCurrentView(session)}>{locale === "es" ? "Buscar" : "Go"}</button>
          </div>
          <div className="mt-4 grid gap-3">
            {customers.items.map((item) => (
              <button className="card w-full p-3 text-left" key={item.id} type="button" onClick={() => fetchCustomerDetail(item.id)}>
                <p className="font-semibold">{item.full_name}</p>
                <p className="text-xs text-[var(--muted)]">{item.email}</p>
                <p className="text-xs text-[var(--muted)]">{locale === "es" ? "Citas" : "Appointments"}: {item.total_appointments} · {locale === "es" ? "Reseñas" : "Reviews"}: {item.total_reviews}</p>
              </button>
            ))}
          </div>
          <div className="mt-4 flex items-center justify-between text-sm">
            <span>{customers.total} {locale === "es" ? "total" : "total"}</span>
            <div className="flex gap-2">
              <button className="landing-button-secondary text-xs" type="button" onClick={() => setPage((prev) => Math.max(1, prev - 1))}>{locale === "es" ? "Anterior" : "Prev"}</button>
              <button className="landing-button-secondary text-xs" type="button" onClick={() => setPage((prev) => prev + 1)}>{locale === "es" ? "Siguiente" : "Next"}</button>
            </div>
          </div>
        </article>
        <article className="card p-5">
          <h3 className="text-lg font-semibold">{locale === "es" ? "Detalle completo" : "Full profile"}</h3>
          {selectedCustomer ? (
            <div className="mt-3 space-y-2 text-sm">
              <p><strong>{selectedCustomer.full_name}</strong> · {selectedCustomer.email}</p>
              <p>{locale === "es" ? "Citas" : "Appointments"}: {selectedCustomer.appointments.length}</p>
              <p>{locale === "es" ? "Reseñas" : "Reviews"}: {selectedCustomer.reviews.length}</p>
              <p>{locale === "es" ? "Conversaciones" : "Conversations"}: {selectedCustomer.conversations.length}</p>
            </div>
          ) : (
            <p className="mt-3 text-sm text-[var(--muted)]">{locale === "es" ? "Selecciona un cliente" : "Select a customer"}</p>
          )}
        </article>
      </section>
    );
  };

  const renderAppointmentsView = () => (
    <section className="card p-5">
      <h2 className="text-xl font-semibold">{locale === "es" ? "Citas del sistema" : "System appointments"}</h2>
      <div className="mt-4 grid gap-2">
        {(appointments?.items ?? []).map((item) => (
          <article className="card p-3" key={item.id}>
            <p className="text-sm font-semibold">{item.client_name ?? "Client"} → {item.groomer_name ?? "Groomer"}</p>
            <p className="text-xs text-[var(--muted)]">{item.status} · {formatDateTime(item.scheduled_at)}</p>
            <p className="text-xs text-[var(--muted)]">{item.service_items.map((service) => SERVICE_LABELS[service.service_code]?.[locale] ?? service.service_code).join(", ")} · RD${Number(item.total_amount).toFixed(2)}</p>
          </article>
        ))}
      </div>
      <div className="mt-4 flex items-center justify-between text-sm">
        <span>{appointments?.total ?? 0} {locale === "es" ? "total" : "total"}</span>
        <div className="flex gap-2">
          <button className="landing-button-secondary text-xs" type="button" onClick={() => setPage((prev) => Math.max(1, prev - 1))}>{locale === "es" ? "Anterior" : "Prev"}</button>
          <button className="landing-button-secondary text-xs" type="button" onClick={() => setPage((prev) => prev + 1)}>{locale === "es" ? "Siguiente" : "Next"}</button>
        </div>
      </div>
    </section>
  );

  const renderChatsView = () => (
    <section className="grid gap-4 lg:grid-cols-[1.2fr_1fr]">
      <article className="card p-5">
        <h2 className="text-xl font-semibold">{locale === "es" ? "Chats del sistema" : "System chats"}</h2>
        <div className="mt-4 grid gap-2">
          {(chats?.items ?? []).map((item) => (
            <button className="card w-full p-3 text-left" key={item.conversation_id} type="button" onClick={() => fetchConversationMessages(item.conversation_id)}>
              <p className="text-sm font-semibold">{item.client_name ?? "Client"} ↔ {item.groomer_name ?? "Groomer"}</p>
              <p className="text-xs text-[var(--muted)]">{item.last_message_preview ?? "-"}</p>
            </button>
          ))}
        </div>
        <div className="mt-4 flex items-center justify-between text-sm">
          <span>{chats?.total ?? 0} {locale === "es" ? "total" : "total"}</span>
          <div className="flex gap-2">
            <button className="landing-button-secondary text-xs" type="button" onClick={() => setPage((prev) => Math.max(1, prev - 1))}>{locale === "es" ? "Anterior" : "Prev"}</button>
            <button className="landing-button-secondary text-xs" type="button" onClick={() => setPage((prev) => prev + 1)}>{locale === "es" ? "Siguiente" : "Next"}</button>
          </div>
        </div>
      </article>
      <article className="card p-5">
        <h3 className="text-lg font-semibold">{locale === "es" ? "Mensajes" : "Messages"}</h3>
        {selectedConversationId && chatMessages ? (
          <div className="chat-thread mt-3 max-h-[30rem] overflow-auto">
            {chatMessages.items.map((item) => (
              <div
                className={`chat-row ${item.sender_id === chats?.items.find((chat) => chat.conversation_id === selectedConversationId)?.groomer_id ? "chat-row-out" : "chat-row-in"}`}
                key={item.id}
              >
                <div
                  className={`chat-bubble ${item.sender_id === chats?.items.find((chat) => chat.conversation_id === selectedConversationId)?.groomer_id ? "chat-bubble-out" : "chat-bubble-in"}`}
                >
                  <div className="flex items-center gap-2">
                    <span className="avatar-chip">{item.sender_photo_url ? <Image alt={item.sender_name ?? "User"} className="h-full w-full object-cover" height={28} src={item.sender_photo_url} unoptimized width={28} /> : (item.sender_name ?? "U").slice(0, 1).toUpperCase()}</span>
                    <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--muted)]">{item.sender_name ?? "User"}</p>
                  </div>
                  <p className="text-sm">{item.body}</p>
                  {item.attachment_type === "image" && item.attachment_url ? (
                    <Image alt="attachment" className="mt-1 max-h-48 rounded-lg object-cover" height={192} src={item.attachment_url} unoptimized width={256} />
                  ) : null}
                  <p className="text-[11px] text-[var(--muted)]">{formatDateTime(item.created_at)}</p>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="mt-3 text-sm text-[var(--muted)]">{locale === "es" ? "Selecciona una conversación" : "Select a conversation"}</p>
        )}
      </article>
    </section>
  );

  return (
    <main className="panel-shell">
      <section className="panel-header flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-4xl font-semibold">{section.title}</h1>
          <p className="text-sm text-[var(--muted)]">{section.subtitle}</p>
          <p className="mt-2 flex items-center gap-2 text-sm font-semibold">
            <span className="avatar-chip">
              {session?.profilePhotoUrl ? <Image alt={session.fullName} className="h-full w-full object-cover" height={28} src={session.profilePhotoUrl} unoptimized width={28} /> : session?.fullName.slice(0, 1).toUpperCase()}
            </span>
            {locale === "es" ? `Hola ${session?.fullName ?? ""}` : `Hello ${session?.fullName ?? ""}`}
          </p>
        </div>
        <div className="flex gap-2">
          <button className="landing-button-secondary text-sm" type="button" onClick={() => router.push("/")}>{locale === "es" ? "Ir al inicio" : "Go home"}</button>
          <button
            className="landing-button-secondary text-sm"
            type="button"
            onClick={() => {
              clearSession();
              router.push("/login");
            }}
          >
            {locale === "es" ? "Cerrar sesión" : "Logout"}
          </button>
        </div>
      </section>

      <section className="card p-3">
        <div className="menu-pills">
          {menuItems.map((item) => (
            <button
              className={`landing-button-secondary text-xs ${view === item.key ? "bg-[var(--brand)] text-white" : ""}`}
              key={item.key}
              type="button"
              onClick={() => {
                setView(item.key);
                setPage(1);
              }}
            >
              <span className="relative inline-flex items-center gap-1">
                {item.label}
                {item.key === "groomers" && pendingMarkedIds.length > 0 ? (
                  <span className="notification-dot">{pendingMarkedIds.length}</span>
                ) : null}
              </span>
            </button>
          ))}
        </div>
      </section>

      {error ? <p className="text-sm text-red-700">{error}</p> : null}
      {success ? <p className="text-sm text-green-700">{success}</p> : null}

      {view === "dashboard" ? (
        <>
          <section className="card p-4">
            <div className="grid gap-2 md:grid-cols-[220px_220px_220px_auto] md:items-end">
              <select className="field" value={timeframe} onChange={(event) => setTimeframe(event.target.value)}>
                <option value="today">{locale === "es" ? "Hoy" : "Today"}</option>
                <option value="7d">{locale === "es" ? "Ultimos 7 dias" : "Last 7 days"}</option>
                <option value="30d">{locale === "es" ? "Ultimos 30 dias" : "Last 30 days"}</option>
                <option value="90d">{locale === "es" ? "Ultimos 90 dias" : "Last 90 days"}</option>
                <option value="custom">{locale === "es" ? "Rango personalizado" : "Custom range"}</option>
              </select>
              <input className="field" type="date" value={rangeStart} onChange={(event) => setRangeStart(event.target.value)} disabled={timeframe !== "custom"} />
              <input className="field" type="date" value={rangeEnd} onChange={(event) => setRangeEnd(event.target.value)} disabled={timeframe !== "custom"} />
              <button className="action-primary" type="button" onClick={() => session && fetchOverview(session)}>{locale === "es" ? "Aplicar" : "Apply"}</button>
            </div>
            <p className="mt-2 text-xs text-[var(--muted)]">{locale === "es" ? "Vista inicial: hoy" : "Initial view: today"} · {overview?.start_date ?? "-"} - {overview?.end_date ?? "-"}</p>
          </section>

          <section className="grid gap-3 md:grid-cols-4">
            {stats.map((item) => (
              <article className="card p-4" key={item.label}>
                <p className="text-3xl font-semibold text-[var(--brand)]">{item.value}</p>
                <p className="mt-1 text-sm text-[var(--muted)]">{item.label}</p>
              </article>
            ))}
            <article className="card p-4">
              <p className="text-3xl font-semibold text-[var(--brand)]">{overview?.total_payments_captured ?? summary?.total_payments_captured ?? 0}</p>
              <p className="mt-1 text-sm text-[var(--muted)]">{locale === "es" ? "Pagos capturados" : "Captured payments"}</p>
            </article>
          </section>

          <section className="grid gap-4 lg:grid-cols-2">
            <article className="card p-4">
              <h3 className="text-lg font-semibold">{locale === "es" ? "Tendencia diaria" : "Daily trend"}</h3>
              <svg className="mt-3 h-44 w-full" viewBox="0 0 520 180">
                {(overview?.trend ?? []).map((point, index, all) => {
                  const x = all.length <= 1 ? 0 : (index / (all.length - 1)) * 500 + 10;
                  const yA = 165 - (point.appointments / maxTrendValue) * 140;
                  const yR = 165 - (point.reviews / maxTrendValue) * 140;
                  const yU = 165 - (point.new_users / maxTrendValue) * 140;
                  const next = all[index + 1];
                  if (!next) {
                    return (
                      <g key={`${point.date}_${index}`}>
                        <circle cx={x} cy={yA} fill="#0f766e" r="2" />
                        <circle cx={x} cy={yR} fill="#b45309" r="2" />
                        <circle cx={x} cy={yU} fill="#2563eb" r="2" />
                      </g>
                    );
                  }
                  const nx = (index + 1) / (all.length - 1) * 500 + 10;
                  const nyA = 165 - (next.appointments / maxTrendValue) * 140;
                  const nyR = 165 - (next.reviews / maxTrendValue) * 140;
                  const nyU = 165 - (next.new_users / maxTrendValue) * 140;
                  return (
                    <g key={`${point.date}_${index}`}>
                      <line x1={x} x2={nx} y1={yA} y2={nyA} stroke="#0f766e" strokeWidth="2" />
                      <line x1={x} x2={nx} y1={yR} y2={nyR} stroke="#b45309" strokeWidth="2" />
                      <line x1={x} x2={nx} y1={yU} y2={nyU} stroke="#2563eb" strokeWidth="2" />
                    </g>
                  );
                })}
              </svg>
              <p className="mt-2 text-xs text-[var(--muted)]">{locale === "es" ? "Verde: citas · Naranja: reseñas · Azul: usuarios" : "Green: appointments · Amber: reviews · Blue: users"}</p>
            </article>
            <article className="card p-4">
              <h3 className="text-lg font-semibold">{locale === "es" ? "Estados de citas" : "Appointment status"}</h3>
              <div className="mt-3 grid gap-2">
                {(overview?.appointment_status_breakdown ?? []).map((item) => {
                  const total = Math.max(1, (overview?.total_appointments ?? 0));
                  const width = Math.max(6, (item.count / total) * 100);
                  return (
                    <div key={item.status}>
                      <div className="flex items-center justify-between text-xs">
                        <span className="capitalize">{item.status}</span>
                        <span>{item.count}</span>
                      </div>
                      <div className="mt-1 h-2 rounded-full bg-[color-mix(in_srgb,var(--foreground)_8%,transparent)]">
                        <div className="h-2 rounded-full bg-[var(--brand)]" style={{ width: `${width}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </article>
          </section>
        </>
      ) : null}

      {view === "groomers" ? renderGroomerView() : null}
      {view === "customers" ? renderCustomerView() : null}
      {view === "appointments" ? renderAppointmentsView() : null}
      {view === "chats" ? renderChatsView() : null}
      {previewImageUrl ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true" onClick={() => setPreviewImageUrl(null)}>
          <div className="relative max-h-[88vh] max-w-5xl" onClick={(event) => event.stopPropagation()}>
            <button className="landing-button-secondary absolute right-2 top-2 z-10 text-xs" type="button" onClick={() => setPreviewImageUrl(null)}>
              {locale === "es" ? "Cerrar" : "Close"}
            </button>
            <Image alt="Application preview" className="max-h-[88vh] w-auto rounded-xl object-contain" height={1200} src={previewImageUrl} unoptimized width={1200} />
          </div>
        </div>
      ) : null}
      {sessionToast ? (
        <div className="session-toast" role="status" aria-live="polite">
          <p className="text-sm">{sessionToast.message}</p>
          <button className="action-primary mt-2 text-xs" type="button" onClick={sessionToast.onAction}>
            {sessionToast.actionLabel}
          </button>
        </div>
      ) : null}
    </main>
  );
}
