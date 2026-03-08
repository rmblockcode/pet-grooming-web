"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";

import { getSession } from "@/lib/auth";
import { apiRequest } from "@/lib/api-client";
import { uploadImageToCloudinary } from "@/lib/cloudinary";
import { useLanguage } from "@/i18n/language-provider";

const PET_TYPES = ["dog", "cat"];
const PET_SIZES = ["xs", "s", "m", "l", "xl"];
const SERVICE_CODES = ["bath_dry", "trim", "deshedding", "ears", "nails"];

type ApplicationResponse = {
  id: string;
  status: string;
  approval_count?: number;
  legal_name?: string;
  national_id: string;
  city: string;
  base_address: string;
  years_experience: number;
  operation_mode: string;
  accepted_pet_types: string[];
  accepted_pet_sizes: string[];
  coverage_areas: string[];
  service_capabilities: Array<Record<string, unknown>>;
  application_photo_urls: string[];
};

export default function GroomerApplicationPage() {
  const router = useRouter();
  const { t, locale } = useLanguage();
  const [sessionToken, setSessionToken] = useState<string | null>(null);
  const [applicantName, setApplicantName] = useState("");
  const [nationalId, setNationalId] = useState("");
  const [city, setCity] = useState("");
  const [baseAddress, setBaseAddress] = useState("");
  const [yearsExperience, setYearsExperience] = useState(0);
  const [operationMode, setOperationMode] = useState("both");
  const [acceptedPetTypes, setAcceptedPetTypes] = useState<string[]>([]);
  const [acceptedPetSizes, setAcceptedPetSizes] = useState<string[]>([]);
  const [coverageAreasText, setCoverageAreasText] = useState("");
  const [selectedServices, setSelectedServices] = useState<string[]>([]);
  const [servicePriceMap, setServicePriceMap] = useState<Record<string, string>>({});
  const [applicationPhotoUrls, setApplicationPhotoUrls] = useState<string[]>([]);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [approvalCount, setApprovalCount] = useState(0);

  const section = t("groomerApplication") as {
    title: string;
    subtitle: string;
    nationalId: string;
    city: string;
    baseAddress: string;
    yearsExperience: string;
    inHome: string;
    salon: string;
    both: string;
    action: string;
  };

  useEffect(() => {
    const session = getSession();
    if (!session) {
      router.push("/login");
      return;
    }
    if (session.role !== "groomer") {
      router.push("/");
      return;
    }
    setSessionToken(session.token);

    Promise.all([
      apiRequest<ApplicationResponse>("/groomers/application", { token: session.token }).catch(() => null),
      apiRequest<{
        first_name: string;
        middle_name?: string | null;
        last_name: string;
        second_last_name?: string | null;
      }>("/auth/me", { token: session.token }),
    ])
      .then(([application, me]) => {
        const profileFullName = [me.first_name, me.middle_name, me.last_name, me.second_last_name]
          .filter((part): part is string => Boolean(part && part.trim()))
          .join(" ");
        setApplicantName(profileFullName);

        if (!application) {
          setStatus("draft");
          return;
        }

        setStatus(application.status);
        setApprovalCount(application.approval_count ?? 0);
        setNationalId(application.national_id);
        setCity(application.city);
        setBaseAddress(application.base_address);
        setYearsExperience(application.years_experience);
        setOperationMode(application.operation_mode);
        setAcceptedPetTypes(application.accepted_pet_types ?? []);
        setAcceptedPetSizes(application.accepted_pet_sizes ?? []);
        setCoverageAreasText((application.coverage_areas ?? []).join(", "));
        const enabledServices = (application.service_capabilities ?? [])
          .filter((item) => item.enabled === true)
          .map((item) => String(item.service_code));
        setSelectedServices(enabledServices);
        const prices: Record<string, string> = {};
        (application.service_capabilities ?? []).forEach((item) => {
          const code = String(item.service_code ?? "");
          if (!code) {
            return;
          }
          const price = Number(item.price ?? 0);
          prices[code] = price > 0 ? String(price) : "";
        });
        setServicePriceMap(prices);
        setApplicationPhotoUrls(application.application_photo_urls ?? []);
      })
      .catch(() => {
        setStatus("draft");
      });
  }, [router]);

  const toggleValue = (setState: (items: string[]) => void, values: string[], value: string) => {
    if (values.includes(value)) {
      setState(values.filter((item) => item !== value));
      return;
    }
    setState([...values, value]);
  };

  const handleSubmit = async () => {
    if (!sessionToken) {
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const coverage_areas = coverageAreasText
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean);

      const service_capabilities = selectedServices.map((serviceCode) => ({
        service_code: serviceCode,
        enabled: true,
        price: Number(servicePriceMap[serviceCode] ?? 0),
      }));

      if (service_capabilities.some((item) => !Number.isFinite(item.price) || item.price <= 0)) {
        setError(locale === "es" ? "Cada servicio seleccionado requiere un precio válido" : "Each selected service needs a valid price");
        setLoading(false);
        return;
      }
      if (applicationPhotoUrls.length === 0) {
        setError(locale === "es" ? "Debes subir al menos una foto" : "At least one application photo is required");
        setLoading(false);
        return;
      }
      if (!applicantName.trim()) {
        setError(locale === "es" ? "El nombre del perfil es requerido" : "Profile name is required");
        setLoading(false);
        return;
      }

      const payload = {
        legal_name: applicantName,
        national_id: nationalId,
        city,
        base_address: baseAddress,
        years_experience: yearsExperience,
        operation_mode: operationMode,
        accepted_pet_types: acceptedPetTypes,
        accepted_pet_sizes: acceptedPetSizes,
        coverage_areas,
        service_capabilities,
        application_photo_urls: applicationPhotoUrls,
      };

      await apiRequest<ApplicationResponse>("/groomers/application", {
        method: "POST",
        token: sessionToken,
        body: payload,
      });
      if (status?.toLowerCase() === "approved" && approvalCount >= 2) {
        setError(null);
        return;
      }
      router.push("/groomer/dashboard");
    } catch (requestError) {
      const message = requestError instanceof Error ? requestError.message : (locale === "es" ? "No se pudo guardar el perfil" : "Application submit failed");
      setError(message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="panel-shell max-w-4xl">
      <section className="panel-header">
        <h1 className="text-4xl font-semibold">{status?.toLowerCase() === "approved" && approvalCount >= 2 ? (locale === "es" ? "Perfil de Groomer" : "Groomer Profile") : section.title}</h1>
        <p className="text-sm text-[var(--muted)]">
          {status?.toLowerCase() === "approved" && approvalCount >= 2
            ? (locale === "es" ? "Gestiona y actualiza tu perfil profesional." : "Manage and update your professional profile.")
            : section.subtitle}
        </p>
        <p className="mt-2 text-sm font-semibold text-[var(--brand)]">{locale === "es" ? "Estado" : "Status"}: {status ?? "draft"}</p>
        <button className="landing-button-secondary mt-3 text-sm" type="button" onClick={() => router.push("/groomer/dashboard")}>
          {locale === "es" ? "Volver al panel" : "Back to dashboard"}
        </button>
      </section>

      <section className="card grid gap-3 p-5 md:grid-cols-2">
          <div className="md:col-span-2">
            <p className="text-sm text-[var(--muted)]">{locale === "es" ? "Nombre del perfil" : "Profile name"}</p>
            <p className="mt-1 text-sm font-semibold">{applicantName || "-"}</p>
          </div>
          <label className="floating-field">
            <input
              className="floating-input"
              placeholder=" "
              value={nationalId}
              onChange={(event) => setNationalId(event.target.value)}
            />
            <span className="floating-label">{section.nationalId}</span>
          </label>
          <label className="floating-field">
            <input className="floating-input" placeholder=" " value={city} onChange={(event) => setCity(event.target.value)} />
            <span className="floating-label">{section.city}</span>
          </label>
          <label className="floating-field">
            <input
              className="floating-input"
              placeholder=" "
              value={baseAddress}
              onChange={(event) => setBaseAddress(event.target.value)}
            />
            <span className="floating-label">{section.baseAddress}</span>
          </label>
          <label className="floating-field">
            <input
              className="floating-input"
              placeholder=" "
              type="number"
              value={yearsExperience}
              onChange={(event) => setYearsExperience(Number(event.target.value))}
            />
            <span className="floating-label">{section.yearsExperience}</span>
          </label>
          <label className="floating-field">
            <select
              className="floating-input"
              data-has-value={operationMode ? "true" : "false"}
              value={operationMode}
              onChange={(event) => setOperationMode(event.target.value)}
            >
              <option value="in_home">{section.inHome}</option>
              <option value="salon">{section.salon}</option>
              <option value="both">{section.both}</option>
            </select>
            <span className="floating-label">{locale === "es" ? "Modalidad" : "Operation mode"}</span>
          </label>

          <div className="card p-3 md:col-span-2">
            <p className="text-sm font-semibold">{locale === "es" ? "Tipos de mascota aceptados" : "Accepted pet types"}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {PET_TYPES.map((value) => (
                <button
                  key={value}
                  type="button"
                  className={`choice-pill ${acceptedPetTypes.includes(value) ? "choice-pill-active" : ""}`}
                  onClick={() => toggleValue(setAcceptedPetTypes, acceptedPetTypes, value)}
                >
                  {value}
                </button>
              ))}
            </div>
          </div>

          <div className="card p-3 md:col-span-2">
            <p className="text-sm font-semibold">{locale === "es" ? "Tamaños de mascota aceptados" : "Accepted pet sizes"}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {PET_SIZES.map((value) => (
                <button
                  key={value}
                  type="button"
                  className={`choice-pill ${acceptedPetSizes.includes(value) ? "choice-pill-active" : ""}`}
                  onClick={() => toggleValue(setAcceptedPetSizes, acceptedPetSizes, value)}
                >
                  {value.toUpperCase()}
                </button>
              ))}
            </div>
          </div>

          <div className="card p-3 md:col-span-2">
            <p className="text-sm font-semibold">{locale === "es" ? "Servicios y capacidades" : "Service capabilities"}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {SERVICE_CODES.map((value) => (
                <div className="flex items-center gap-2" key={value}>
                  <button
                    type="button"
                    className={`choice-pill ${selectedServices.includes(value) ? "choice-pill-active" : ""}`}
                    onClick={() => toggleValue(setSelectedServices, selectedServices, value)}
                  >
                    {value}
                  </button>
                  {selectedServices.includes(value) ? (
                    <label className="floating-field w-28">
                      <input
                        className="floating-input"
                        placeholder=" "
                        value={servicePriceMap[value] ?? ""}
                        onChange={(event) =>
                          setServicePriceMap((previous) => ({
                            ...previous,
                            [value]: event.target.value,
                          }))
                        }
                      />
                      <span className="floating-label">{locale === "es" ? "Precio" : "Price"}</span>
                    </label>
                  ) : null}
                </div>
              ))}
            </div>
          </div>

          <div className="md:col-span-2">
            <div className="mb-3 grid gap-2">
              <p className="text-sm font-semibold">{locale === "es" ? "Fotos del perfil (requeridas)" : "Application photos (required)"}</p>
              <input
                accept=".jpg,.jpeg,.png,.webp"
                className="field"
                type="file"
                onChange={async (event) => {
                  const file = event.target.files?.[0];
                  if (!file || !sessionToken) {
                    return;
                  }
                  setUploadingPhoto(true);
                  try {
                    const uploaded = await uploadImageToCloudinary(sessionToken, file, "application");
                    setApplicationPhotoUrls((previous) => [...previous, uploaded.secure_url]);
                  } catch (uploadError) {
                    const message = uploadError instanceof Error ? uploadError.message : (locale === "es" ? "No se pudo subir la foto" : "Photo upload failed");
                    setError(message);
                  } finally {
                    setUploadingPhoto(false);
                  }
                }}
              />
              <div className="flex flex-wrap gap-2">
                {applicationPhotoUrls.map((url) => (
                  <div className="relative" key={url}>
                    <Image alt="Application" className="h-20 w-20 rounded-lg object-cover" height={80} src={url} unoptimized width={80} />
                    <button
                      className="absolute right-1 top-1 rounded-full bg-white px-1 text-xs"
                      type="button"
                      onClick={() => setApplicationPhotoUrls((previous) => previous.filter((item) => item !== url))}
                    >
                      x
                    </button>
                  </div>
                ))}
              </div>
            </div>
            <label className="floating-field">
              <input
                className="floating-input"
                placeholder=" "
                data-has-value={coverageAreasText.trim() ? "true" : "false"}
                value={coverageAreasText}
                onChange={(event) => setCoverageAreasText(event.target.value)}
              />
              <span className="floating-label">
                {locale === "es" ? "Zonas de cobertura (separadas por comas)" : "Coverage areas (comma separated)"}
              </span>
            </label>
          </div>

          {error ? <p className="text-sm text-red-700 md:col-span-2">{error}</p> : null}

          <div className="md:col-span-2">
          <button className="action-primary w-full md:w-64" type="button" onClick={handleSubmit} disabled={loading || uploadingPhoto}>
              {loading
                ? "..."
                : status?.toLowerCase() === "approved" && approvalCount >= 2
                  ? (locale === "es" ? "Guardar cambios" : "Save changes")
                  : section.action}
            </button>
          </div>
      </section>
    </main>
  );
}
