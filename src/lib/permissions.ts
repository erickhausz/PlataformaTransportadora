import type { UserRole } from "@/generated/prisma/enums";

/**
 * Matriz de permissões por papel.
 * DISPATCHER opera cargas mas não vê o P&L; VIEWER vê tudo e não altera nada.
 */
const MATRIX = {
  "finance:read": ["OWNER", "ADMIN", "VIEWER"],
  "finance:write": ["OWNER", "ADMIN"],
  "fleet:read": ["OWNER", "ADMIN", "DISPATCHER", "VIEWER"],
  "fleet:write": ["OWNER", "ADMIN"],
  "routes:read": ["OWNER", "ADMIN", "DISPATCHER", "VIEWER"],
  "routes:write": ["OWNER", "ADMIN", "DISPATCHER"],
  "settings:write": ["OWNER", "ADMIN"],
  // Usuários do escritório (convidar administradores, papéis, desativar): só o dono
  "users:manage": ["OWNER"],
} as const satisfies Record<string, readonly UserRole[]>;

export type Permission = keyof typeof MATRIX;

export function can(role: UserRole, permission: Permission): boolean {
  return (MATRIX[permission] as readonly UserRole[]).includes(role);
}
