/** Itens críticos da inspeção diária do DOT (DVIR) exibidos no app do motorista. */
export const DVIR_ITEMS = ["brakes", "tires", "lights", "leaks", "coupling", "emergency"] as const;
export type DvirItem = (typeof DVIR_ITEMS)[number];

/** Tipos de documento do porta-luvas digital, na ordem em que a fiscalização costuma pedir. */
export const VEHICLE_DOC_TYPES = ["CAB_CARD", "INSURANCE", "ANNUAL_INSPECTION", "IFTA_LICENSE", "PERMIT", "LEASE_CONTRACT", "OTHER"] as const;
