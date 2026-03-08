"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { getSession, saveSession, getDashboardPathByRole } from "@/lib/auth";
import { apiRequest } from "@/lib/api-client";
import { useLanguage } from "@/i18n/language-provider";
import { AuthLoginResponse } from "@/types/domain";

export default function LoginPage() {
  const router = useRouter();
  const { t } = useLanguage();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const login = t("login") as {
    title: string;
    subtitle: string;
    helper: string;
    home: string;
    email: string;
    password: string;
    action: string;
    forgot: string;
    create: string;
  };

  useEffect(() => {
    const existingSession = getSession();
    if (!existingSession) {
      return;
    }
    router.replace(getDashboardPathByRole(existingSession.role));
  }, [router]);

  const handleLogin = async () => {
    setError(null);
    setLoading(true);
    try {
      const response = await apiRequest<AuthLoginResponse>("/auth/login", {
        method: "POST",
        body: { email, password },
      });
      saveSession({
        id: response.user.id,
        role: response.user.role,
        email: response.user.email,
        fullName: response.user.full_name,
        profilePhotoUrl: response.user.profile_photo_url,
        token: response.access_token,
      });
      router.push(getDashboardPathByRole(response.user.role));
    } catch (requestError) {
      const message = requestError instanceof Error ? requestError.message : "Login failed";
      setError(message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="panel-shell max-w-lg justify-center">
      <section className="panel-header">
        <Link className="text-sm font-semibold underline" href="/">
          {login.home}
        </Link>
        <h1 className="text-3xl font-semibold md:text-4xl">{login.title}</h1>
        <p className="mt-2 text-sm text-[var(--muted)]">{login.subtitle}</p>
      </section>

      <section className="card p-6">
        <p className="text-sm text-[var(--muted)]">{login.helper}</p>
        <form className="mt-5 space-y-4">
          <input
            className="field"
            placeholder={login.email}
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
          <input
            className="field"
            placeholder={login.password}
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
          {error ? <p className="text-sm text-red-700">{error}</p> : null}
          <button className="action-primary w-full" type="button" onClick={handleLogin} disabled={loading}>
            {loading ? "..." : login.action}
          </button>
        </form>
        <div className="mt-4 flex items-center justify-between text-sm">
          <button className="text-[var(--muted)] underline" type="button">
            {login.forgot}
          </button>
          <Link className="font-semibold underline" href="/register">
            {login.create}
          </Link>
        </div>
      </section>
    </main>
  );
}
