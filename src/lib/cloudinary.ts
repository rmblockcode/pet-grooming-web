import { apiRequest } from "@/lib/api-client";

type UploadPurpose = "profile" | "application" | "chat";

type UploadSignature = {
  timestamp: number;
  signature: string;
  folder: string;
  api_key: string;
  cloud_name: string;
  allowed_formats: string[];
  max_bytes: number;
};

export async function uploadImageToCloudinary(
  token: string | null,
  file: File,
  purpose: UploadPurpose,
): Promise<{ secure_url: string; public_id: string }> {
  const signature = await apiRequest<UploadSignature>("/uploads/signature", {
    method: "POST",
    token: token ?? undefined,
    body: { purpose },
  });

  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (!signature.allowed_formats.includes(ext)) {
    throw new Error(`Unsupported image format. Allowed: ${signature.allowed_formats.join(", ")}`);
  }
  if (file.size > signature.max_bytes) {
    throw new Error(`Image too large. Max ${Math.round(signature.max_bytes / (1024 * 1024))}MB`);
  }

  const formData = new FormData();
  formData.append("file", file);
  formData.append("api_key", signature.api_key);
  formData.append("timestamp", String(signature.timestamp));
  formData.append("signature", signature.signature);
  formData.append("folder", signature.folder);

  const response = await fetch(
    `https://api.cloudinary.com/v1_1/${signature.cloud_name}/image/upload`,
    {
      method: "POST",
      body: formData,
    },
  );

  if (!response.ok) {
    const payload = await response.json().catch(() => ({ error: { message: "Upload failed" } }));
    throw new Error(payload?.error?.message ?? "Upload failed");
  }

  const payload = (await response.json()) as { secure_url: string; public_id: string };
  return payload;
}
