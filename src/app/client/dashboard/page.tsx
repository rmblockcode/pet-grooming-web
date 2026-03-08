"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";

import { clearSession, getSession, startSessionMonitor } from "@/lib/auth";
import { apiRequest } from "@/lib/api-client";
import { uploadImageToCloudinary } from "@/lib/cloudinary";
import { connectRealtime, playNotificationSound } from "@/lib/realtime";
import { useLanguage } from "@/i18n/language-provider";
import {
  Appointment,
  ChatConversationSummary,
  ChatMessage,
  DashboardClientSummary,
  GroomerSearchItem,
  UserSession,
} from "@/types/domain";

type ConversationResponse = { conversation_id: string };
type ClientView = "dashboard" | "find" | "appointments" | "chat" | "reviews";

const SERVICE_OPTIONS = [
  { code: "bath_dry", en: "Bath and Dry", es: "Baño y secado" },
  { code: "trim", en: "Trim and Style", es: "Corte y estilo" },
  { code: "deshedding", en: "Deshedding", es: "Deslanado" },
  { code: "ears", en: "Ear Cleaning", es: "Limpieza de oídos" },
  { code: "nails", en: "Nail Care", es: "Corte de uñas" },
];

const STATUS_LABELS: Record<string, { en: string; es: string }> = {
  requested: { en: "Requested", es: "Solicitada" },
  accepted: { en: "Accepted", es: "Aceptada" },
  rejected: { en: "Rejected", es: "Rechazada" },
  scheduled: { en: "Scheduled", es: "Programada" },
  completed: { en: "Completed", es: "Completada" },
  cancelled: { en: "Cancelled", es: "Cancelada" },
};

export default function ClientDashboardPage() {
  const router = useRouter();
  const { t, locale } = useLanguage();
  const [session, setSession] = useState<UserSession | null>(null);
  const [sessionReady, setSessionReady] = useState(false);
  const [summary, setSummary] = useState<DashboardClientSummary | null>(null);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [groomers, setGroomers] = useState<GroomerSearchItem[]>([]);
  const [selectedGroomerId, setSelectedGroomerId] = useState("");
  const [searchCity, setSearchCity] = useState("Santo Domingo");
  const [searchServiceCode, setSearchServiceCode] = useState("bath_dry");
  const [selectedServiceCodes, setSelectedServiceCodes] = useState<string[]>([]);
  const [scheduledAt, setScheduledAt] = useState("");
  const [address, setAddress] = useState("");
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [messageBody, setMessageBody] = useState("");
  const [chatExpanded, setChatExpanded] = useState(false);
  const [reviewAppointmentId, setReviewAppointmentId] = useState("");
  const [reviewRating, setReviewRating] = useState("5");
  const [reviewComment, setReviewComment] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [view, setView] = useState<ClientView>("dashboard");
  const [chatNotifications, setChatNotifications] = useState(0);
  const [activeConversationTitle, setActiveConversationTitle] = useState<string | null>(null);
  const [chatAttachmentUrl, setChatAttachmentUrl] = useState<string | null>(null);
  const [chatAttachmentPublicId, setChatAttachmentPublicId] = useState<string | null>(null);
  const [uploadingAttachment, setUploadingAttachment] = useState(false);
  const [sessionToast, setSessionToast] = useState<{ message: string; actionLabel: string; onAction: () => void } | null>(null);

  const section = t("clientDashboard") as {
    title: string;
    subtitle: string;
    miniStats: Array<{ value: string; label: string }>;
  };

  const completedAppointments = useMemo(
    () => appointments.filter((item) => item.status === "completed"),
    [appointments],
  );

  const selectedGroomer = useMemo(
    () => groomers.find((item) => item.groomer_id === selectedGroomerId) ?? null,
    [groomers, selectedGroomerId],
  );

  const selectedServicesWithPricing = useMemo(() => {
    if (!selectedGroomer) {
      return [] as Array<{ service_code: string; price: number }>;
    }
    const serviceMap = new Map(selectedGroomer.service_pricing.map((item) => [item.service_code, item.price]));
    return selectedServiceCodes
      .filter((code) => serviceMap.has(code))
      .map((code) => ({ service_code: code, price: serviceMap.get(code) ?? 0 }));
  }, [selectedGroomer, selectedServiceCodes]);

  const selectedTotalAmount = useMemo(
    () => selectedServicesWithPricing.reduce((sum, item) => sum + item.price, 0),
    [selectedServicesWithPricing],
  );
  const selectedDepositAmount = useMemo(() => Number((selectedTotalAmount * 0.3).toFixed(2)), [selectedTotalAmount]);

  const fetchDashboardData = async (activeSession: UserSession) => {
    const [summaryResponse, appointmentsResponse] = await Promise.all([
      apiRequest<DashboardClientSummary>("/dashboards/client/summary", {
        token: activeSession.token,
      }),
      apiRequest<Appointment[]>("/appointments", { token: activeSession.token }),
    ]);
    setSummary(summaryResponse);
    setAppointments(appointmentsResponse);
  };

  const getSeenMap = useCallback((sessionId: string): Record<string, string> => {
    if (typeof window === "undefined") {
      return {};
    }
    try {
      const raw = window.localStorage.getItem(`chat_seen_${sessionId}`);
      return raw ? (JSON.parse(raw) as Record<string, string>) : {};
    } catch {
      return {};
    }
  }, []);

  const saveSeenMap = useCallback((sessionId: string, value: Record<string, string>) => {
    if (typeof window === "undefined") {
      return;
    }
    window.localStorage.setItem(`chat_seen_${sessionId}`, JSON.stringify(value));
  }, []);

  const refreshChatNotifications = useCallback(async (activeSession: UserSession) => {
    const conversations = await apiRequest<ChatConversationSummary[]>("/chat/conversations", {
      token: activeSession.token,
    });
    const seenMap = getSeenMap(activeSession.id);
    const incoming = conversations.filter((conversation) => {
      if (!conversation.latest_message_at || !conversation.latest_sender_id) {
        return false;
      }
      if (conversation.latest_sender_id === activeSession.id) {
        return false;
      }
      const seenAt = seenMap[conversation.conversation_id];
      return !seenAt || new Date(conversation.latest_message_at).getTime() > new Date(seenAt).getTime();
    });
    setChatNotifications(incoming.length);
  }, [getSeenMap]);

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
    if (session.role !== "client") {
      router.push("/");
      return;
    }

    const timer = window.setTimeout(() => {
      fetchDashboardData(session).catch((requestError) => {
        const message = requestError instanceof Error ? requestError.message : "Failed to load dashboard";
        setError(message);
      });
      const params = new URLSearchParams({ city: "Santo Domingo", service_code: "bath_dry" });
      apiRequest<GroomerSearchItem[]>(`/search/groomers?${params.toString()}`)
        .then((response) => {
          setGroomers(response);
          if (response.length > 0) {
            setSelectedGroomerId(response[0].groomer_id);
            setSelectedServiceCodes(response[0].service_codes.slice(0, 1));
          }
        })
        .catch(() => {
          // silent initial search failure
        });
      refreshChatNotifications(session).catch(() => {
        // silent notification failure
      });
    }, 0);

    return () => window.clearTimeout(timer);
  }, [refreshChatNotifications, router, session, sessionReady]);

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
      if (event.type === "chat_message_received") {
        setChatNotifications((prev) => prev + 1);
        playNotificationSound();
      }
    });
    const interval = window.setInterval(() => {
      refreshChatNotifications(session).catch(() => {
        // silent polling failure
      });
    }, 8000);
    return () => {
      window.clearInterval(interval);
      disconnect();
    };
  }, [refreshChatNotifications, session]);

  const stats = [
    { value: String(summary?.active_requests ?? 0), label: section.miniStats[0].label },
    { value: String(summary?.upcoming_appointments ?? 0), label: section.miniStats[1].label },
    { value: String(summary?.completed_appointments ?? 0), label: section.miniStats[2].label },
  ];

  const menuItems: Array<{ key: ClientView; label: string }> = [
    { key: "dashboard", label: locale === "es" ? "Dashboard" : "Dashboard" },
    { key: "find", label: locale === "es" ? "Buscar" : "Find" },
    { key: "appointments", label: locale === "es" ? "Citas" : "Appointments" },
    { key: "chat", label: locale === "es" ? "Chat" : "Chat" },
    { key: "reviews", label: locale === "es" ? "Reseñas" : "Reviews" },
  ];

  const handleLogout = () => {
    clearSession();
    router.push("/login");
  };

  const handleSearch = async () => {
    setError(null);
    const params = new URLSearchParams();
    if (searchCity.trim()) {
      params.set("city", searchCity.trim());
    }
    if (searchServiceCode.trim()) {
      params.set("service_code", searchServiceCode.trim());
    }

    try {
      const response = await apiRequest<GroomerSearchItem[]>(`/search/groomers?${params.toString()}`);
      setGroomers(response);
      setSelectedGroomerId(response[0]?.groomer_id ?? "");
      setSelectedServiceCodes(response[0]?.service_codes.slice(0, 1) ?? []);
    } catch (requestError) {
      const message = requestError instanceof Error ? requestError.message : "Search failed";
      setError(message);
    }
  };

  const handleCreateAppointment = async () => {
    if (!session) {
      return;
    }

    if (!selectedGroomerId) {
      setError(locale === "es" ? "Selecciona un groomer antes de solicitar la cita" : "Select a groomer before requesting an appointment");
      return;
    }

    if (!scheduledAt.trim()) {
      setError(locale === "es" ? "Selecciona fecha y hora para la cita" : "Select a date and time for the appointment");
      return;
    }

    if (!address.trim()) {
      setError(locale === "es" ? "Ingresa la dirección del servicio" : "Enter the service address");
      return;
    }

    if (selectedServiceCodes.length === 0) {
      setError(locale === "es" ? "Selecciona al menos un servicio" : "Select at least one service");
      return;
    }

    const scheduledDate = new Date(scheduledAt);
    if (Number.isNaN(scheduledDate.getTime())) {
      setError(locale === "es" ? "La fecha y hora no son válidas" : "Date and time are not valid");
      return;
    }

    if (selectedServicesWithPricing.some((item) => item.price <= 0)) {
      setError(locale === "es" ? "Algunos servicios no tienen precio válido" : "Some services do not have valid pricing");
      return;
    }

    setError(null);
    setSuccess(null);
    try {
      await apiRequest<Appointment>("/appointments", {
        method: "POST",
        token: session.token,
        body: {
          groomer_id: selectedGroomerId,
          scheduled_at: scheduledDate.toISOString(),
          address,
          service_codes: selectedServiceCodes,
        },
      });
      await fetchDashboardData(session);
      setSuccess(locale === "es" ? "Solicitud creada correctamente" : "Appointment request created successfully");
      setScheduledAt("");
      setAddress("");
    } catch (requestError) {
      const message = requestError instanceof Error ? requestError.message : "Appointment request failed";
      setError(message);
    }
  };

  const openChatForAppointment = async (appointment: Appointment) => {
    if (!session) {
      return;
    }
    setError(null);
    try {
      const conversation = await apiRequest<ConversationResponse>(
        `/chat/conversations?client_id=${appointment.client_id}&groomer_id=${appointment.groomer_id}`,
        {
          method: "POST",
          token: session.token,
        },
      );
      setActiveConversationId(conversation.conversation_id);
      setActiveConversationTitle(
        `${appointment.client_name ?? (locale === "es" ? "Cliente" : "Client")} ↔ ${appointment.groomer_name ?? "Groomer"}`,
      );
      const response = await apiRequest<ChatMessage[]>(
        `/chat/conversations/${conversation.conversation_id}/messages`,
        { token: session.token },
      );
      setMessages(response);
      const seenMap = getSeenMap(session.id);
      const latest = response.at(-1)?.created_at;
      if (latest) {
        seenMap[conversation.conversation_id] = latest;
        saveSeenMap(session.id, seenMap);
      }
      await refreshChatNotifications(session);
    } catch (requestError) {
      const message = requestError instanceof Error ? requestError.message : "Chat open failed";
      setError(message);
    }
  };

  const sendMessage = async () => {
    if (!session || !activeConversationId) {
      return;
    }
    if (!messageBody.trim() && !chatAttachmentUrl) {
      return;
    }
    try {
      await apiRequest(`/chat/conversations/${activeConversationId}/messages`, {
        method: "POST",
        token: session.token,
        body: {
          body: messageBody.trim(),
          attachment_type: chatAttachmentUrl ? "image" : "none",
          attachment_url: chatAttachmentUrl,
          attachment_public_id: chatAttachmentPublicId,
        },
      });
      const response = await apiRequest<ChatMessage[]>(
        `/chat/conversations/${activeConversationId}/messages`,
        { token: session.token },
      );
      setMessages(response);
      setMessageBody("");
      setChatAttachmentUrl(null);
      setChatAttachmentPublicId(null);
      const seenMap = getSeenMap(session.id);
      const latest = response.at(-1)?.created_at;
      if (latest) {
        seenMap[activeConversationId] = latest;
        saveSeenMap(session.id, seenMap);
      }
      await refreshChatNotifications(session);
    } catch (requestError) {
      const message = requestError instanceof Error ? requestError.message : "Message send failed";
      setError(message);
    }
  };

  const submitReview = async () => {
    if (!session || !reviewAppointmentId || !reviewComment.trim()) {
      return;
    }
    setError(null);
    setSuccess(null);
    try {
      await apiRequest("/reviews", {
        method: "POST",
        token: session.token,
        body: {
          appointment_id: reviewAppointmentId,
          rating: Number(reviewRating),
          comment: reviewComment,
        },
      });
      setSuccess(locale === "es" ? "Reseña enviada correctamente" : "Review submitted successfully");
      setReviewComment("");
      setReviewAppointmentId("");
      setReviewRating("5");
    } catch (requestError) {
      const message = requestError instanceof Error ? requestError.message : "Review submit failed";
      setError(message);
    }
  };

  const labelForService = (code: string) => {
    const found = SERVICE_OPTIONS.find((item) => item.code === code);
    if (!found) {
      return code;
    }
    return locale === "es" ? found.es : found.en;
  };

  const labelForStatus = (status: string) => {
    return STATUS_LABELS[status]?.[locale] ?? status;
  };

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
          <button className="landing-button-secondary text-sm" type="button" onClick={() => router.push("/")}>{locale === "es" ? "Ir al home" : "Go home"}</button>
          <button className="landing-button-secondary text-sm" type="button" onClick={handleLogout}>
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
              onClick={() => setView(item.key)}
            >
              <span className="relative inline-flex items-center gap-1">
                {item.label}
                {item.key === "chat" && chatNotifications > 0 ? (
                  <span className="notification-dot">{chatNotifications}</span>
                ) : null}
              </span>
            </button>
          ))}
        </div>
      </section>

      {view === "dashboard" ? <section className="grid gap-3 md:grid-cols-3">
        {stats.map((item) => (
          <article className="card p-4" key={item.label}>
            <p className="text-3xl font-semibold text-[var(--brand)]">{item.value}</p>
            <p className="mt-1 text-sm text-[var(--muted)]">{item.label}</p>
          </article>
        ))}
      </section> : null}

      {error ? <p className="text-sm text-red-700">{error}</p> : null}
      {success ? <p className="text-sm text-green-700">{success}</p> : null}

      {view === "find" ? <section className="grid gap-4 md:grid-cols-2">
        <article className="card p-5">
          <h2 className="text-xl font-semibold">{locale === "es" ? "Buscar groomers aprobados" : "Search approved groomers"}</h2>
          <div className="mt-3 grid gap-3">
            <input
              className="field"
              placeholder={locale === "es" ? "Ciudad (ej. Santo Domingo)" : "City (e.g. Santo Domingo)"}
              value={searchCity}
              onChange={(event) => setSearchCity(event.target.value)}
            />
            <select className="field" value={searchServiceCode} onChange={(event) => setSearchServiceCode(event.target.value)}>
              {SERVICE_OPTIONS.map((service) => (
                <option key={service.code} value={service.code}>
                  {locale === "es" ? service.es : service.en}
                </option>
              ))}
            </select>
            <button className="action-primary" type="button" onClick={handleSearch}>
              {locale === "es" ? "Buscar" : "Search"}
            </button>
          </div>
          <div className="mt-4 grid gap-2">
            {groomers.map((groomer) => (
              <button
                key={groomer.groomer_id}
                type="button"
                className={`card p-3 text-left ${selectedGroomerId === groomer.groomer_id ? "border-[var(--brand)]" : ""}`}
                onClick={() => {
                  setSelectedGroomerId(groomer.groomer_id);
                  setSelectedServiceCodes(groomer.service_codes.slice(0, 1));
                }}
              >
                <p className="font-semibold">{groomer.display_name}</p>
                <p className="text-sm text-[var(--muted)]">
                  {groomer.city} · {groomer.operation_mode}
                </p>
                <p className="text-xs text-[var(--muted)]">
                  {locale === "es" ? "Servicios" : "Services"}: {groomer.service_codes.map(labelForService).join(", ")}
                </p>
                <p className="text-xs text-[var(--muted)]">
                  {locale === "es" ? "Precios" : "Pricing"}: {groomer.service_pricing.map((item) => `${labelForService(item.service_code)} RD$${item.price.toFixed(0)}`).join(" · ")}
                </p>
              </button>
            ))}
          </div>
        </article>

        <article className="card p-5">
          <h2 className="text-xl font-semibold">{locale === "es" ? "Crear solicitud de cita" : "Create appointment request"}</h2>
          <div className="mt-3 grid gap-3">
            <input
              className="field"
              type="datetime-local"
              value={scheduledAt}
              onChange={(event) => setScheduledAt(event.target.value)}
            />
            <input
              className="field"
              placeholder={locale === "es" ? "Dirección del servicio" : "Service address"}
              value={address}
              onChange={(event) => setAddress(event.target.value)}
            />
            <div className="card p-3">
              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">
                {locale === "es" ? "Servicios de la cita" : "Appointment services"}
              </p>
              <div className="mt-2 grid gap-2">
                {(selectedGroomer?.service_pricing ?? []).map((service) => {
                  const checked = selectedServiceCodes.includes(service.service_code);
                  return (
                    <label className="flex items-center justify-between gap-2 text-sm" key={service.service_code}>
                      <span className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(event) => {
                            const next = event.target.checked
                              ? [...selectedServiceCodes, service.service_code]
                              : selectedServiceCodes.filter((code) => code !== service.service_code);
                            setSelectedServiceCodes(next);
                          }}
                        />
                        {labelForService(service.service_code)}
                      </span>
                      <span className="text-[var(--muted)]">RD${service.price.toFixed(0)}</span>
                    </label>
                  );
                })}
              </div>
              <p className="mt-3 text-sm font-semibold">
                {locale === "es" ? "Total" : "Total"}: RD${selectedTotalAmount.toFixed(2)} · {locale === "es" ? "Depósito (30%)" : "Deposit (30%)"}: RD${selectedDepositAmount.toFixed(2)}
              </p>
            </div>
            <button
              className="action-primary"
              type="button"
              onClick={handleCreateAppointment}
            >
              {locale === "es" ? "Solicitar cita" : "Request appointment"}
            </button>
          </div>
        </article>
      </section> : null}

      {view === "appointments" || view === "chat" ? <section className="grid gap-4 md:grid-cols-2">
        <article className="card p-5">
          <h2 className="text-xl font-semibold">{locale === "es" ? "Seguimiento de citas" : "Track appointment status"}</h2>
          <div className="mt-3 grid gap-2">
            {appointments.map((appointment) => (
              <div className="card p-3" key={appointment.id}>
                <p className="text-sm font-semibold">
                  {appointment.groomer_name ?? "Groomer"} · {labelForStatus(appointment.status)}
                </p>
                <p className="text-xs text-[var(--muted)]">
                  {new Date(appointment.scheduled_at).toLocaleString()} · {appointment.address}
                </p>
                <p className="text-xs text-[var(--muted)]">
                  {(appointment.service_items ?? []).map((item) => labelForService(item.service_code)).join(", ")} · RD${Number(appointment.total_amount).toFixed(2)}
                </p>
                <div className="mt-2 flex gap-2">
                  <button
                    className="landing-button-secondary text-xs"
                    type="button"
                    onClick={() => openChatForAppointment(appointment)}
                  >
                    {locale === "es" ? "Abrir chat" : "Open chat"}
                  </button>
                  {appointment.status === "completed" ? (
                    <button
                      className="landing-button-secondary text-xs"
                      type="button"
                      onClick={() => setReviewAppointmentId(appointment.id)}
                    >
                      {locale === "es" ? "Reseñar" : "Review"}
                    </button>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        </article>

        <article className="card p-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xl font-semibold">{locale === "es" ? "Chat" : "Chat"}</h2>
            <button
              className="landing-button-secondary text-xs"
              type="button"
              onClick={() => setChatExpanded((prev) => !prev)}
            >
              {chatExpanded ? (locale === "es" ? "Compactar" : "Collapse") : locale === "es" ? "Expandir" : "Expand"}
            </button>
          </div>
          {activeConversationId ? (
            <>
              <p className="mt-2 text-xs text-[var(--muted)]">{activeConversationTitle ?? `Conversation: ${activeConversationId.slice(0, 8)}`}</p>
              <div className={`chat-thread mt-3 overflow-auto ${chatExpanded ? "max-h-[32rem]" : "max-h-64"}`}>
                {messages.map((message) => (
                  <div className={`chat-row ${message.sender_id === session?.id ? "chat-row-out" : "chat-row-in"}`} key={message.id}>
                    <div className={`chat-bubble ${message.sender_id === session?.id ? "chat-bubble-out" : "chat-bubble-in"}`}>
                      <div className="flex items-center gap-2">
                        <span className="avatar-chip">
                          {message.sender_photo_url ? (
                            <Image alt={message.sender_name ?? "User"} className="h-full w-full object-cover" height={28} src={message.sender_photo_url} unoptimized width={28} />
                          ) : (
                            (message.sender_name ?? "U").slice(0, 1).toUpperCase()
                          )}
                        </span>
                        <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--muted)]">{message.sender_name ?? (message.sender_id === session?.id ? (locale === "es" ? "Yo" : "Me") : (locale === "es" ? "Contacto" : "Contact"))}</p>
                      </div>
                      <p className="text-sm">{message.body}</p>
                      {message.attachment_type === "image" && message.attachment_url ? (
                        <Image alt="attachment" className="mt-1 max-h-48 rounded-lg object-cover" height={192} src={message.attachment_url} unoptimized width={256} />
                      ) : null}
                      <p className="text-[11px] text-[var(--muted)]">{new Date(message.created_at).toLocaleTimeString()}</p>
                    </div>
                  </div>
                ))}
              </div>
              <div className="mt-3 grid gap-2">
                <div className="flex gap-2">
                  <input
                    accept=".jpg,.jpeg,.png,.webp"
                    className="field"
                    type="file"
                    onChange={async (event) => {
                      const file = event.target.files?.[0];
                      if (!file || !session) {
                        return;
                      }
                      setUploadingAttachment(true);
                      try {
                        const uploaded = await uploadImageToCloudinary(session.token, file, "chat");
                        setChatAttachmentUrl(uploaded.secure_url);
                        setChatAttachmentPublicId(uploaded.public_id);
                      } catch (uploadError) {
                        const message = uploadError instanceof Error ? uploadError.message : "Attachment upload failed";
                        setError(message);
                      } finally {
                        setUploadingAttachment(false);
                      }
                    }}
                  />
                </div>
                {chatAttachmentUrl ? <Image alt="pending attachment" className="h-20 w-20 rounded-lg object-cover" height={80} src={chatAttachmentUrl} unoptimized width={80} /> : null}
                <div className="flex gap-2">
                <input
                  className="field"
                  placeholder={locale === "es" ? "Escribe un mensaje" : "Type message"}
                  value={messageBody}
                  onChange={(event) => setMessageBody(event.target.value)}
                />
                <button className="action-primary" type="button" onClick={sendMessage} disabled={uploadingAttachment}>
                  {locale === "es" ? "Enviar" : "Send"}
                </button>
                </div>
              </div>
            </>
          ) : (
            <p className="mt-3 text-sm text-[var(--muted)]">
              {locale === "es" ? "Selecciona una cita y haz clic en Abrir chat." : "Select an appointment and click Open chat."}
            </p>
          )}
        </article>
      </section> : null}

      {view === "reviews" ? <section className="card p-5">
        <h2 className="text-xl font-semibold">
          {locale === "es" ? "Dejar reseña al completar la cita" : "Leave a review once appointment is completed"}
        </h2>
        <div className="mt-3 grid gap-3 md:grid-cols-[1fr_140px_1fr_auto]">
          <select className="field" value={reviewAppointmentId} onChange={(event) => setReviewAppointmentId(event.target.value)}>
            <option value="">{locale === "es" ? "Selecciona cita completada" : "Select completed appointment"}</option>
            {completedAppointments.map((appointment) => (
              <option key={appointment.id} value={appointment.id}>
                {(appointment.groomer_name ?? "Groomer")} - {new Date(appointment.scheduled_at).toLocaleDateString()}
              </option>
            ))}
          </select>
          <select className="field" value={reviewRating} onChange={(event) => setReviewRating(event.target.value)}>
            {[5, 4, 3, 2, 1].map((value) => (
              <option key={value} value={String(value)}>
                {locale === "es" ? `${value} estrellas` : `${value} stars`}
              </option>
            ))}
          </select>
          <input
            className="field"
            placeholder={locale === "es" ? "Comentario" : "Review comment"}
            value={reviewComment}
            onChange={(event) => setReviewComment(event.target.value)}
          />
          <button className="action-primary" type="button" onClick={submitReview} disabled={!reviewAppointmentId || !reviewComment.trim()}>
            {locale === "es" ? "Enviar" : "Submit"}
          </button>
        </div>
      </section> : null}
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
