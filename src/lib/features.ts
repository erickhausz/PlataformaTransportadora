/**
 * Módulos ligados nesta instalação. A operação escolheu usar só financeiro (entradas e saídas),
 * conciliação de recibos do motorista e manutenção: cargas/rotas ficam escondidas, não apagadas.
 * Para voltar a exibir, troque `loads` para true (ou defina NEXT_PUBLIC_FEATURE_LOADS=1 na Vercel).
 */
export const FEATURES = {
  loads: process.env.NEXT_PUBLIC_FEATURE_LOADS === "1",
};

/** Telas do módulo de cargas: calculadora, quadro de despacho, cargas, planejador, clientes e acertos. */
export const LOAD_NAV_KEYS = new Set(["analyzer", "dispatch", "routes", "planner", "customers", "settlements"]);

export const isNavVisible = (key: string) => FEATURES.loads || !LOAD_NAV_KEYS.has(key);
