import { UserSession } from "@/types/domain";

export type RealtimeEvent = {
  type: string;
  [key: string]: unknown;
};

function getWsBaseUrl(): string {
  const api = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8000/api/v1";
  if (api.startsWith("https://")) {
    return api.replace("https://", "wss://");
  }
  return api.replace("http://", "ws://");
}

export function connectRealtime(
  session: UserSession,
  onEvent: (event: RealtimeEvent) => void,
): () => void {
  const ws = new WebSocket(`${getWsBaseUrl()}/notifications/ws?token=${encodeURIComponent(session.token)}`);

  ws.onmessage = (message) => {
    try {
      const payload = JSON.parse(message.data) as RealtimeEvent;
      onEvent(payload);
    } catch {
      // ignore malformed payload
    }
  };

  const ping = window.setInterval(() => {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send("ping");
    }
  }, 20000);

  return () => {
    window.clearInterval(ping);
    ws.close();
  };
}

export function playNotificationSound(): void {
  const context = new AudioContext();
  const oscillator = context.createOscillator();
  const gainNode = context.createGain();

  oscillator.type = "sine";
  oscillator.frequency.setValueAtTime(880, context.currentTime);
  gainNode.gain.setValueAtTime(0.02, context.currentTime);
  gainNode.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + 0.22);

  oscillator.connect(gainNode);
  gainNode.connect(context.destination);
  oscillator.start();
  oscillator.stop(context.currentTime + 0.22);
}
