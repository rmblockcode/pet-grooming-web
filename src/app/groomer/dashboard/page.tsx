"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";

import { clearSession, getSession, startSessionMonitor } from "@/lib/auth";
import { apiRequest } from "@/lib/api-client";
import { uploadImageToCloudinary } from "@/lib/cloudinary";
import { useLanguage } from "@/i18n/language-provider";
import { connectRealtime, playNotificationSound } from "@/lib/realtime";
import { Appointment, ChatConversationSummary, ChatMessage, DashboardGroomerSummary, UserSession } from "@/types/domain";

type ConversationResponse = { conversation_id: string };
type GroomerView = "dashboard" | "calendar" | "appointments" | "chat";

const STATUS_LABELS: Record<string, { en: string; es: string }> = {
  requested: { en: "Requested", es: "Solicitada" },
  accepted: { en: "Accepted", es: "Aceptada" },
  rejected: { en: "Rejected", es: "Rechazada" },
  scheduled: { en: "Scheduled", es: "Programada" },
  completed: { en: "Completed", es: "Completada" },
  cancelled: { en: "Cancelled", es: "Cancelada" },
};

export default function GroomerDashboardPage() {
  const router = useRouter();
  const { t, locale } = useLanguage();
  const [session, setSession] = useState<UserSession | null>(null);
  const [sessionReady, setSessionReady] = useState(false);
  const [summary, setSummary] = useState<DashboardGroomerSummary | null>(null);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [view, setView] = useState<GroomerView>("dashboard");
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [messageBody, setMessageBody] = useState("");
  const [chatExpanded, setChatExpanded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [chatNotifications, setChatNotifications] = useState(0);
  const [activeConversationTitle, setActiveConversationTitle] = useState<string | null>(null);
  const [chatAttachmentUrl, setChatAttachmentUrl] = useState<string | null>(null);
  const [chatAttachmentPublicId, setChatAttachmentPublicId] = useState<string | null>(null);
  const [uploadingAttachment, setUploadingAttachment] = useState(false);
  const [sessionToast, setSessionToast] = useState<{ message: string; actionLabel: string; onAction: () => void } | null>(null);
  const [firstName, setFirstName] = useState("");
  const [middleName, setMiddleName] = useState("");
  const [lastName, setLastName] = useState("");
  const [secondLastName, setSecondLastName] = useState("");
  const [profilePhotoUrl, setProfilePhotoUrl] = useState("");

  const section = t("groomerDashboard") as {
    title: string;
    subtitle: string;
    applicationStatus: string;
    currentStatus: string;
    action: string;
  };

  const fetchData = async (activeSession: UserSession) => {
    const [summaryResponse, appointmentsResponse] = await Promise.all([
      apiRequest<DashboardGroomerSummary>("/dashboards/groomer/summary", {
        token: activeSession.token,
      }),
      apiRequest<Appointment[]>("/appointments", { token: activeSession.token }),
    ]);
    setSummary(summaryResponse);
    setAppointments(appointmentsResponse);
    const me = await apiRequest<{
      first_name: string;
      middle_name?: string | null;
      last_name: string;
      second_last_name?: string | null;
      profile_photo_url: string;
    }>("/auth/me", { token: activeSession.token });
    setFirstName(me.first_name);
    setMiddleName(me.middle_name ?? "");
    setLastName(me.last_name);
    setSecondLastName(me.second_last_name ?? "");
    setProfilePhotoUrl(me.profile_photo_url);
  };

  const saveProfile = async () => {
    if (!session) {
      return;
    }
    await apiRequest("/auth/me", {
      method: "PATCH",
      token: session.token,
      body: {
        first_name: firstName,
        middle_name: middleName || null,
        last_name: lastName,
        second_last_name: secondLastName || null,
        profile_photo_url: profilePhotoUrl,
      },
    });
    setSuccess(locale === "es" ? "Perfil actualizado" : "Profile updated");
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
    if (session.role !== "groomer") {
      router.push("/");
      return;
    }

    const timer = window.setTimeout(() => {
      fetchData(session).catch((requestError) => {
        const message = requestError instanceof Error ? requestError.message : "Failed to load dashboard";
        setError(message);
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

  const quickItems = [
    `${locale === "es" ? "Solicitudes pendientes" : "Pending requests"}: ${summary?.pending_requests ?? 0}`,
    `${locale === "es" ? "Agenda de hoy" : "Today schedule"}: ${summary?.today_schedule ?? 0}`,
    `${locale === "es" ? "Citas completadas" : "Completed appointments"}: ${summary?.completed_appointments ?? 0}`,
  ];

  const appointmentsByDay = useMemo(() => {
    return appointments.reduce<Record<string, Appointment[]>>((accumulator, appointment) => {
      const day = new Date(appointment.scheduled_at).toLocaleDateString();
      if (!accumulator[day]) {
        accumulator[day] = [];
      }
      accumulator[day].push(appointment);
      return accumulator;
    }, {});
  }, [appointments]);

  const menuItems: Array<{ key: GroomerView; label: string }> = [
    { key: "dashboard", label: locale === "es" ? "Dashboard" : "Dashboard" },
    { key: "calendar", label: locale === "es" ? "Calendario" : "Calendar" },
    { key: "appointments", label: locale === "es" ? "Citas" : "Appointments" },
    { key: "chat", label: locale === "es" ? "Chat" : "Chat" },
  ];

  const updateAppointmentStatus = async (appointmentId: string, action: "accept" | "complete") => {
    if (!session) {
      return;
    }
    setError(null);
    setSuccess(null);
    try {
      await apiRequest(`/appointments/${appointmentId}/${action}`, {
        method: "POST",
        token: session.token,
      });
      await fetchData(session);
      setSuccess(
        action === "accept"
          ? locale === "es"
            ? "Cita aceptada correctamente"
            : "Appointment accepted successfully"
          : locale === "es"
            ? "Cita completada correctamente"
            : "Appointment completed successfully",
      );
    } catch (requestError) {
      const message = requestError instanceof Error ? requestError.message : "Appointment update failed";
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
      setView("chat");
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
      const message = requestError instanceof Error ? requestError.message : "Failed to open chat";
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
      const response = await apiRequest<ChatMessage[]>(`/chat/conversations/${activeConversationId}/messages`, {
        token: session.token,
      });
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
      const message = requestError instanceof Error ? requestError.message : "Failed to send message";
      setError(message);
    }
  };

  return (
    <main className="panel-shell">
      <section className="panel-header flex items-start justify-between gap-4">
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

      {error ? <p className="text-sm text-red-700">{error}</p> : null}
      {success ? <p className="text-sm text-green-700">{success}</p> : null}

      {view === "dashboard" ? (
        <>
          <section className="grid gap-3 md:grid-cols-3">
            {quickItems.map((item) => (
              <article className="card p-4" key={item}>
                <p className="text-sm font-semibold">{item}</p>
              </article>
            ))}
          </section>

          <section className="card p-4">
            <h2 className="text-xl font-semibold">{section.applicationStatus}</h2>
            <p className="mt-2 text-sm text-[var(--muted)]">{summary?.application_status ?? section.currentStatus}</p>
            <Link className="action-primary mt-4 inline-block" href="/groomer/application">
              {locale === "es" ? "Abrir perfil" : "Open profile"}
            </Link>
          </section>

          <section className="card p-4">
            <h2 className="text-xl font-semibold">{locale === "es" ? "Perfil" : "Profile"}</h2>
            <div className="mt-3 grid gap-2 md:grid-cols-2">
              <input className="field" placeholder={locale === "es" ? "Primer nombre" : "First name"} value={firstName} onChange={(event) => setFirstName(event.target.value)} />
              <input className="field" placeholder={locale === "es" ? "Segundo nombre" : "Middle name"} value={middleName} onChange={(event) => setMiddleName(event.target.value)} />
              <input className="field" placeholder={locale === "es" ? "Primer apellido" : "Last name"} value={lastName} onChange={(event) => setLastName(event.target.value)} />
              <input className="field" placeholder={locale === "es" ? "Segundo apellido" : "Second last name"} value={secondLastName} onChange={(event) => setSecondLastName(event.target.value)} />
            </div>
            <div className="mt-3 grid gap-2">
              <input
                accept=".jpg,.jpeg,.png,.webp"
                className="field"
                type="file"
                onChange={async (event) => {
                  const file = event.target.files?.[0];
                  if (!file || !session) {
                    return;
                  }
                  const uploaded = await uploadImageToCloudinary(session.token, file, "profile");
                  setProfilePhotoUrl(uploaded.secure_url);
                }}
              />
              {profilePhotoUrl ? <Image alt="Profile" className="h-16 w-16 rounded-full object-cover" height={64} src={profilePhotoUrl} unoptimized width={64} /> : null}
            </div>
            <button className="action-primary mt-3" type="button" onClick={saveProfile}>{locale === "es" ? "Guardar perfil" : "Save profile"}</button>
          </section>
        </>
      ) : null}

      {view === "calendar" ? (
        <section className="card p-5">
          <h2 className="text-xl font-semibold">{locale === "es" ? "Calendario de citas" : "Appointments calendar"}</h2>
          <div className="mt-4 grid gap-3">
            {Object.entries(appointmentsByDay).map(([day, dayAppointments]) => (
              <article className="card p-3" key={day}>
                <p className="text-sm font-semibold">{day}</p>
                <div className="mt-2 space-y-2">
                  {dayAppointments.map((appointment) => (
                    <div className="rounded-lg border border-[color-mix(in_srgb,var(--foreground)_10%,transparent)] p-2" key={appointment.id}>
                      <p className="text-sm">{appointment.client_name ?? "Client"} · {new Date(appointment.scheduled_at).toLocaleTimeString()}</p>
                      <p className="text-xs text-[var(--muted)]">{appointment.address}</p>
                    </div>
                  ))}
                </div>
              </article>
            ))}
          </div>
        </section>
      ) : null}

      {view === "appointments" ? (
        <section className="card p-5">
          <h2 className="text-xl font-semibold">{locale === "es" ? "Solicitudes y citas activas" : "Incoming and active appointments"}</h2>
          <div className="mt-3 grid gap-2">
            {appointments.map((appointment) => (
              <div className="card p-3" key={appointment.id}>
                <p className="text-sm font-semibold">
                  {(appointment.client_name ?? "Client")} · {STATUS_LABELS[appointment.status]?.[locale] ?? appointment.status}
                </p>
                <p className="text-xs text-[var(--muted)]">{new Date(appointment.scheduled_at).toLocaleString()} · {appointment.address}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {appointment.status === "requested" ? (
                    <button className="landing-button-secondary text-xs" type="button" onClick={() => updateAppointmentStatus(appointment.id, "accept")}>{locale === "es" ? "Aceptar" : "Accept"}</button>
                  ) : null}
                  {appointment.status === "accepted" || appointment.status === "scheduled" ? (
                    <button className="landing-button-secondary text-xs" type="button" onClick={() => updateAppointmentStatus(appointment.id, "complete")}>{locale === "es" ? "Marcar completada" : "Mark completed"}</button>
                  ) : null}
                  <button className="landing-button-secondary text-xs" type="button" onClick={() => openChatForAppointment(appointment)}>{locale === "es" ? "Abrir chat" : "Open chat"}</button>
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {view === "chat" ? (
        <article className="card p-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xl font-semibold">{locale === "es" ? "Chat con clientes" : "Client chat"}</h2>
            <button className="landing-button-secondary text-xs" type="button" onClick={() => setChatExpanded((prev) => !prev)}>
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
                        <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--muted)]">{message.sender_name ?? (message.sender_id === session?.id ? (locale === "es" ? "Yo" : "Me") : (locale === "es" ? "Cliente" : "Client"))}</p>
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
                {chatAttachmentUrl ? <Image alt="pending attachment" className="h-20 w-20 rounded-lg object-cover" height={80} src={chatAttachmentUrl} unoptimized width={80} /> : null}
                <div className="flex gap-2">
                  <input className="field" placeholder={locale === "es" ? "Escribe un mensaje" : "Type message"} value={messageBody} onChange={(event) => setMessageBody(event.target.value)} />
                  <button className="action-primary" type="button" onClick={sendMessage} disabled={uploadingAttachment}>{locale === "es" ? "Enviar" : "Send"}</button>
                </div>
              </div>
            </>
          ) : (
            <p className="mt-3 text-sm text-[var(--muted)]">{locale === "es" ? "Selecciona una cita y haz clic en Abrir chat." : "Select an appointment and click Open chat."}</p>
          )}
        </article>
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
