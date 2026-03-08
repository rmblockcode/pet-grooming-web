"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import Image from "next/image";

import { saveSession, getDashboardPathByRole } from "@/lib/auth";
import { apiRequest } from "@/lib/api-client";
import { uploadImageToCloudinary } from "@/lib/cloudinary";
import { useLanguage } from "@/i18n/language-provider";
import { AuthLoginResponse, UserRole } from "@/types/domain";

export default function RegisterPage() {
  const router = useRouter();
  const { t } = useLanguage();
  const [firstName, setFirstName] = useState("");
  const [middleName, setMiddleName] = useState("");
  const [lastName, setLastName] = useState("");
  const [secondLastName, setSecondLastName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [profilePhotoUrl, setProfilePhotoUrl] = useState("");
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [role, setRole] = useState<UserRole>("client");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const register = t("register") as {
    title: string;
    subtitle: string;
    helper: string;
    home: string;
    firstName: string;
    middleName: string;
    lastName: string;
    secondLastName: string;
    profilePhoto: string;
    email: string;
    password: string;
    roleClient: string;
    roleGroomer: string;
    action: string;
    signIn: string;
  };

  const handleRegister = async () => {
    setError(null);
    setLoading(true);
    try {
      await apiRequest("/auth/register", {
        method: "POST",
        body: {
          first_name: firstName,
          middle_name: middleName || null,
          last_name: lastName,
          second_last_name: secondLastName || null,
          profile_photo_url: profilePhotoUrl,
          email,
          password,
          role,
        },
      });

      const loginResponse = await apiRequest<AuthLoginResponse>("/auth/login", {
        method: "POST",
        body: { email, password },
      });
      saveSession({
        id: loginResponse.user.id,
        role: loginResponse.user.role,
        email: loginResponse.user.email,
        fullName: loginResponse.user.full_name,
        profilePhotoUrl: loginResponse.user.profile_photo_url,
        token: loginResponse.access_token,
      });
      router.push(getDashboardPathByRole(loginResponse.user.role));
    } catch (requestError) {
      const message = requestError instanceof Error ? requestError.message : "Registration failed";
      setError(message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="panel-shell max-w-lg justify-center">
      <section className="panel-header">
        <Link className="text-sm font-semibold underline" href="/">
          {register.home}
        </Link>
        <h1 className="text-3xl font-semibold md:text-4xl">{register.title}</h1>
        <p className="mt-2 text-sm text-[var(--muted)]">{register.subtitle}</p>
      </section>

      <section className="card p-6">
        <p className="text-sm text-[var(--muted)]">{register.helper}</p>
        <form className="mt-5 space-y-4">
          <input
            className="field"
            placeholder={register.firstName}
            type="text"
            value={firstName}
            onChange={(event) => setFirstName(event.target.value)}
          />
          <input
            className="field"
            placeholder={register.middleName}
            type="text"
            value={middleName}
            onChange={(event) => setMiddleName(event.target.value)}
          />
          <input
            className="field"
            placeholder={register.lastName}
            type="text"
            value={lastName}
            onChange={(event) => setLastName(event.target.value)}
          />
          <input
            className="field"
            placeholder={register.secondLastName}
            type="text"
            value={secondLastName}
            onChange={(event) => setSecondLastName(event.target.value)}
          />
          <input
            className="field"
            placeholder={register.email}
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
          <input
            className="field"
            placeholder={register.password}
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
          <select className="field" value={role} onChange={(event) => setRole(event.target.value as UserRole)}>
            <option value="client">{register.roleClient}</option>
            <option value="groomer">{register.roleGroomer}</option>
          </select>
          <div className="grid gap-2">
            <label className="text-xs font-semibold uppercase tracking-[0.08em] text-[var(--muted)]">{register.profilePhoto}</label>
            <input
              accept=".jpg,.jpeg,.png,.webp"
              className="field"
              type="file"
              onChange={async (event) => {
                const file = event.target.files?.[0];
                if (!file) {
                  return;
                }
                setError(null);
                setUploadingPhoto(true);
                try {
                  const uploaded = await uploadImageToCloudinary(null, file, "profile");
                  setProfilePhotoUrl(uploaded.secure_url);
                } catch (uploadError) {
                  const message = uploadError instanceof Error ? uploadError.message : "Image upload failed";
                  setError(message);
                } finally {
                  setUploadingPhoto(false);
                }
              }}
            />
            {profilePhotoUrl ? <Image alt="Profile" className="h-16 w-16 rounded-full object-cover" height={64} src={profilePhotoUrl} unoptimized width={64} /> : null}
          </div>
          {error ? <p className="text-sm text-red-700">{error}</p> : null}
          <button className="action-primary w-full" type="button" onClick={handleRegister} disabled={loading || uploadingPhoto || !profilePhotoUrl}>
            {loading ? "..." : register.action}
          </button>
        </form>
        <Link className="mt-4 inline-block text-sm font-semibold underline" href="/login">
          {register.signIn}
        </Link>
      </section>
    </main>
  );
}
