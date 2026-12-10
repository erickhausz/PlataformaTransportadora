"use client";

import { useActionState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import type { ActionResult } from "@/server/action-utils";

type FormAction = (prev: ActionResult | null, formData: FormData) => Promise<ActionResult>;

/**
 * useActionState + feedback padrão: toast de sucesso e navegação, ou toast de erro.
 * Retorna `fieldError(name)` com a chave de tradução do erro do campo.
 */
export function useFormAction(
  action: FormAction,
  opts: { redirectTo?: string; successMessage?: string; onSuccess?: () => void } = {},
) {
  const router = useRouter();
  const t = useTranslations();

  // O feedback roda dentro da própria action (e não num efeito) para disparar uma vez por envio
  const [state, formAction, pending] = useActionState<ActionResult | null, FormData>(async (prev, formData) => {
    const res = await action(prev, formData);
    if (res.ok) {
      // successMessage "" = a própria action já mostrou uma mensagem mais específica
      if (opts.successMessage !== "") toast.success(opts.successMessage ?? t("common.saved"));
      opts.onSuccess?.();
      if (opts.redirectTo) router.push(opts.redirectTo);
      else router.refresh();
    } else {
      toast.error(t(res.error as never));
    }
    return res;
  }, null);

  const fieldError = (name: string) => (state && !state.ok ? (state.fieldErrors?.[name] ?? null) : null);
  return { formAction, pending, fieldError };
}
