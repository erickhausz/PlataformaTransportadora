import "server-only";
import { z } from "zod";
import { ForbiddenError } from "@/lib/session";

/**
 * Resultado padrão das Server Actions. `error` e `fieldErrors` carregam chaves de
 * tradução (ex.: "validation.required"), traduzidas no cliente.
 */
export type ActionResult<T = undefined> =
  | { ok: true; data?: T }
  | { ok: false; error: string; fieldErrors?: Record<string, string> };

/** Campo numérico de formulário: vazio vira 0, valor negativo é inválido. */
export const money = z.preprocess(
  (v) => (v === "" || v === null || v === undefined ? 0 : v),
  z.coerce.number().min(0, "validation.positive"),
);

/** Campo numérico opcional: vazio vira null. */
export const optionalNumber = z.preprocess(
  (v) => (v === "" || v === null || v === undefined ? null : v),
  z.coerce.number().min(0, "validation.positive").nullable(),
);

export const optionalText = z.preprocess(
  (v) => (typeof v === "string" && v.trim() === "" ? null : typeof v === "string" ? v.trim() : v ?? null),
  z.string().nullable(),
);

export const requiredText = z.string().trim().min(1, "validation.required");

export const stateCode = z.preprocess(
  (v) => (typeof v === "string" && v.trim() !== "" ? v.trim().toUpperCase() : null),
  z.string().regex(/^[A-Z]{2}$/, "validation.invalid").nullable(),
);

export const optionalDate = z.preprocess(
  (v) => (typeof v === "string" && v !== "" ? new Date(`${v}T00:00:00.000Z`) : null),
  z.date().nullable(),
);

export const checkbox = z.preprocess((v) => v === "on" || v === "true" || v === true, z.boolean());

/** Converte FormData em objeto simples (último valor vence). */
export function formToObject(formData: FormData): Record<string, FormDataEntryValue> {
  const out: Record<string, FormDataEntryValue> = {};
  formData.forEach((value, key) => {
    if (!key.startsWith("$ACTION")) out[key] = value;
  });
  return out;
}

export function zodFieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".");
    if (!out[key]) out[key] = issue.message.startsWith("validation.") ? issue.message : "validation.invalid";
  }
  return out;
}

/** Envolve a action: converte erro de permissão e erros inesperados em resultado tipado. */
export async function runAction<T>(fn: () => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof ForbiddenError) return { ok: false, error: "common.forbidden" };
    // redirect()/notFound() do Next lançam erros especiais que precisam propagar
    if (e && typeof e === "object" && "digest" in e && String((e as { digest: unknown }).digest).startsWith("NEXT_")) throw e;
    // Só mensagem e código: erro do Prisma pode trazer valores da consulta (dados financeiros/PII)
    console.error("[action]", (e as { code?: string })?.code ?? "", (e as Error)?.message ?? e);
    return { ok: false, error: "common.error" };
  }
}
