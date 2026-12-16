"use client";

/**
 * Foto de celular passa fácil de 5 MB; a Vercel aceita ~4,5 MB por requisição. Reduz para
 * no máximo 2000 px em JPEG (legível para recibo/BOL) e mantém o original se não for imagem
 * ou se o navegador não conseguir decodificar (ex.: HEIC fora do Safari).
 */
export async function compressImage(file: File, maxSide = 2000, quality = 0.82): Promise<File> {
  if (!file.type.startsWith("image/") || file.size < 900 * 1024) return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", quality));
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" });
  } catch {
    return file;
  }
}

export const UPLOAD_LIMIT = 4.4 * 1024 * 1024;

export type UploadError = "too_large" | "bad_type" | "upload_failed" | "no_route" | "storage_not_configured" | "unauthorized" | "invalid";

/** Envia arquivo para /api/driver/upload (comprimindo fotos antes). */
export async function uploadDriverFile(kind: "receipt" | "bol" | "pod" | "dvir", file: File, fields: Record<string, string> = {}) {
  const ready = await compressImage(file);
  if (ready.size > UPLOAD_LIMIT) return { ok: false as const, error: "too_large" as UploadError };
  const fd = new FormData();
  fd.append("file", ready);
  fd.append("kind", kind);
  for (const [k, v] of Object.entries(fields)) fd.append(k, v);
  try {
    const res = await fetch("/api/driver/upload", { method: "POST", body: fd });
    const body = (await res.json().catch(() => ({}))) as { error?: UploadError; path?: string; id?: string; autoApproved?: boolean; count?: number };
    return res.ok ? { ok: true as const, ...body } : { ok: false as const, error: body.error ?? "upload_failed" };
  } catch {
    return { ok: false as const, error: "upload_failed" as UploadError };
  }
}

export type GeoFix = { lat: number; lon: number; accuracy: number } | null;

/** GPS do navegador com tempo limite: sem permissão ou sem sinal, segue sem localização. */
export function getPosition(timeoutMs = 8000): Promise<GeoFix> {
  if (typeof navigator === "undefined" || !navigator.geolocation) return Promise.resolve(null);
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), timeoutMs + 500);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        clearTimeout(timer);
        resolve({ lat: p.coords.latitude, lon: p.coords.longitude, accuracy: p.coords.accuracy });
      },
      () => {
        clearTimeout(timer);
        resolve(null);
      },
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 60_000 },
    );
  });
}
