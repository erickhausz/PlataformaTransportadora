/**
 * Fast-track da conciliação. Diesel (base do IFTA), oficina e pneus sempre passam por
 * revisão humana, mesmo que alguém marque a categoria: são os gastos que mais geram erro caro.
 */
export const NEVER_AUTO_APPROVE = new Set<string>(["FUEL", "REPAIRS_MAINTENANCE", "TIRES"]);

/** Categorias que o leitor de recibos reconhece e podem entrar no fast-track. */
export const AUTO_APPROVE_CATEGORIES = ["SCALE_FEES", "TOLLS", "LUMPER_FEES", "MEALS_PER_DIEM", "PARTS_SUPPLIES", "OTHER_EXPENSE"] as const;
