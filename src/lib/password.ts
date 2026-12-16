import { z } from "zod";

/** Política de senha do escritório: 12+ caracteres (frase fácil de lembrar vale mais que símbolos). */
export const passwordSchema = z.string().min(12, "auth.passwordHint").max(128, "validation.invalid");
