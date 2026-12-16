import "server-only";
import { GoogleGenerativeAI, SchemaType, type ResponseSchema } from "@google/generative-ai";

/**
 * Leitura de recibos com o Google Gemini (gemini-3.5-flash por padrão): imagem ou PDF entram direto
 * no modelo, que devolve JSON no esquema abaixo. Para IFTA, recibo de diesel precisa de
 * estado, galões e preço por galão. Sem GEMINI_API_KEY, o usuário preenche à mão.
 */
export const SCAN_CATEGORIES = [
  "FUEL",
  "TIRES",
  "REPAIRS_MAINTENANCE",
  "TOLLS",
  "SCALE_FEES",
  "LUMPER_FEES",
  "MEALS_PER_DIEM",
  "PARTS_SUPPLIES",
  "OTHER_EXPENSE",
] as const;
export type ScanCategory = (typeof SCAN_CATEGORIES)[number];

export type ReceiptScan = {
  vendor: string | null;
  date: string | null;
  totalAmount: number | null;
  category: ScanCategory;
  isFuel: boolean;
  state: string | null;
  gallons: number | null;
  pricePerGallon: number | null;
  summary: string | null;
  confidence: number | null;
  /** Últimos 4 dígitos do cartão impresso no recibo: diz se foi o cartão da empresa ou o pessoal do motorista. */
  cardLast4: string | null;
  paymentType: "CREDIT" | "DEBIT" | "CASH" | "FLEET" | "OTHER" | null;
  /** Combustível: diesel entra no IFTA; gasolina/DEF não. Bomba pré-paga costuma vir sem galões. */
  fuelType: "DIESEL" | "GASOLINE" | "DEF" | "UNKNOWN" | null;
  /** Odômetro impresso no recibo (postos de caminhão e oficinas costumam pedir): mantém a manutenção por milhas em dia. */
  odometer: number | null;
};

// gemini-2.5-flash não está mais disponível para contas novas; GEMINI_MODEL permite trocar sem deploy de código
const MODEL = process.env.GEMINI_MODEL || "gemini-3.5-flash";

const schema: ResponseSchema = {
  type: SchemaType.OBJECT,
  properties: {
    vendor: { type: SchemaType.STRING, nullable: true, description: "Merchant name, e.g. Love's Travel Stops #512, Pilot, TA Petro, Discount Tire" },
    date: { type: SchemaType.STRING, nullable: true, description: "Purchase date in YYYY-MM-DD" },
    totalAmount: { type: SchemaType.NUMBER, nullable: true, description: "Grand total paid in USD" },
    category: { type: SchemaType.STRING, format: "enum", enum: [...SCAN_CATEGORIES] },
    isFuel: { type: SchemaType.BOOLEAN, description: "True when the receipt is mainly diesel/fuel" },
    state: { type: SchemaType.STRING, nullable: true, description: "Two-letter US state where the purchase happened (from the address), e.g. TX" },
    gallons: { type: SchemaType.NUMBER, nullable: true, description: "Diesel gallons purchased (exclude DEF/reefer if itemized separately)" },
    pricePerGallon: { type: SchemaType.NUMBER, nullable: true, description: "Diesel price per gallon in USD" },
    summary: { type: SchemaType.STRING, nullable: true, description: "Short item summary, e.g. '115.4 gal Ultra Low Sulfur Diesel' or '2x Steer Tires Michelin + Alignment'" },
    confidence: { type: SchemaType.NUMBER, nullable: true, description: "0 to 1, how legible and certain the extraction is" },
    cardLast4: { type: SchemaType.STRING, nullable: true, description: "Last 4 digits of the payment card as printed (e.g. ************5450 → 5450)" },
    paymentType: { type: SchemaType.STRING, format: "enum", nullable: true, enum: ["CREDIT", "DEBIT", "CASH", "FLEET", "OTHER"], description: "FLEET for fleet cards (Comdata, EFS, WEX, TCH, Fleet One)" },
    odometer: { type: SchemaType.NUMBER, nullable: true, description: "Vehicle odometer/mileage printed on the receipt (ODOM, MILEAGE, HUB), in miles. Null if absent" },
    fuelType: { type: SchemaType.STRING, format: "enum", nullable: true, enum: ["DIESEL", "GASOLINE", "DEF", "UNKNOWN"], description: "Only for fuel receipts. UNKNOWN when the receipt just says 'Fuel Sale' without product" },
  },
  required: ["category", "isFuel"],
};

const PROMPT = `You are reading a receipt or invoice for a US trucking company (IRS bookkeeping and IFTA fuel tax).
Extract the fields of the JSON schema. Rules:
- Use the GRAND TOTAL actually charged (after discounts, including tax).
- Category: FUEL for diesel/gasoline at truck stops; TIRES for tires/tire service; REPAIRS_MAINTENANCE for shop labor, oil change, PM service, truck wash;
  TOLLS for toll roads; SCALE_FEES for CAT Scale/weigh tickets; LUMPER_FEES for unloading/lumper services; MEALS_PER_DIEM for restaurants/food;
  PARTS_SUPPLIES for parts, straps, tools, DEF purchased alone, supplies; otherwise OTHER_EXPENSE.
- For fuel, read the state from the station address and report gallons and price per gallon of DIESEL only.
- Prepaid pump receipts often show only "Fuel Sale $100.00" with no gallons: then gallons and pricePerGallon must be null and fuelType UNKNOWN.
- Windshield washer fluid, wipers, oil, straps, cleaning supplies → PARTS_SUPPLIES (not FUEL).
- odometer: only if the receipt prints the truck mileage (ODOMETER, ODOM, MILEAGE, HUB MILES); never use unit or pump numbers.
- cardLast4: the last 4 digits of the PAYMENT card (Visa/Mastercard/Amex/Discover/debit/fleet), e.g. "VISA CREDIT #0048" → 0048.
  NEVER use loyalty/rewards card numbers (e.g. "CARD #: **322071 ADVENTURE CLUB", Pilot/Love's rewards), MID, terminal, invoice or auth numbers. paymentType: DEBIT/CREDIT as printed; FLEET for Comdata, EFS, WEX, TCH, Fleet One.
- Dates as YYYY-MM-DD. Unknown values must be null. Never invent numbers.
- The photo may contain SEVERAL separate receipts side by side (e.g. two fuel fills). Return one entry per receipt in "receipts", in order from left to right / top to bottom. Never merge or sum different receipts.`;

const US_STATES = new Set(
  "AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY".split(" "),
);

export const scannerEnabled = () => !!process.env.GEMINI_API_KEY;

/** Normaliza o que o modelo devolveu: números positivos, data e estado válidos. */
function clean(raw: Record<string, unknown>): ReceiptScan {
  const numOrNull = (v: unknown) => {
    const n = typeof v === "string" ? Number(v.replace(/[$,]/g, "")) : Number(v);
    return Number.isFinite(n) && n > 0 ? Math.round(n * 1000) / 1000 : null;
  };
  const date = typeof raw.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(raw.date) ? raw.date : null;
  const state = typeof raw.state === "string" ? raw.state.trim().toUpperCase().slice(0, 2) : null;
  const category = (SCAN_CATEGORIES as readonly string[]).includes(String(raw.category)) ? (raw.category as ScanCategory) : "OTHER_EXPENSE";
  const isFuel = raw.isFuel === true || category === "FUEL";
  const gallons = isFuel ? numOrNull(raw.gallons) : null;
  const total = numOrNull(raw.totalAmount);
  let ppg = isFuel ? numOrNull(raw.pricePerGallon) : null;
  if (isFuel && !ppg && gallons && total) ppg = Math.round((total / gallons) * 1000) / 1000;
  return {
    vendor: typeof raw.vendor === "string" && raw.vendor.trim() ? raw.vendor.trim().slice(0, 120) : null,
    date,
    totalAmount: total === null ? null : Math.round(total * 100) / 100,
    category: isFuel ? "FUEL" : category,
    isFuel,
    state: state && US_STATES.has(state) ? state : null,
    gallons,
    pricePerGallon: ppg,
    summary: typeof raw.summary === "string" && raw.summary.trim() ? raw.summary.trim().slice(0, 200) : null,
    confidence: typeof raw.confidence === "number" ? Math.max(0, Math.min(1, raw.confidence)) : null,
    cardLast4: typeof raw.cardLast4 === "string" && /^\d{4}$/.test(raw.cardLast4.trim().slice(-4)) ? raw.cardLast4.trim().slice(-4) : null,
    paymentType: ["CREDIT", "DEBIT", "CASH", "FLEET", "OTHER"].includes(String(raw.paymentType)) ? (raw.paymentType as ReceiptScan["paymentType"]) : null,
    odometer: (() => {
      const o = Math.round(Number(raw.odometer));
      return Number.isFinite(o) && o > 1000 && o < 3_000_000 ? o : null;
    })(),
    fuelType: isFuel ? (["DIESEL", "GASOLINE", "DEF", "UNKNOWN"].includes(String(raw.fuelType)) ? (raw.fuelType as ReceiptScan["fuelType"]) : "UNKNOWN") : null,
  };
}

// Reserva quando o modelo principal está sobrecarregado (503) ou no limite de uso (429)
const FALLBACK_MODEL = "gemini-3.5-flash-lite";
const isTransient = (e: unknown) => /\b(429|500|503)\b|overloaded|high demand|unavailable/i.test((e as Error)?.message ?? "");

// Uma foto pode ter várias notas lado a lado (ex.: dois abastecimentos): uma entrada por nota
const multiSchema: ResponseSchema = {
  type: SchemaType.OBJECT,
  properties: { receipts: { type: SchemaType.ARRAY, items: schema } },
  required: ["receipts"],
};

/** Primeira nota da imagem (upload do escritório, que é uma nota por arquivo). */
export async function scanReceipt(file: { bytes: Buffer; mime: string }): Promise<ReceiptScan | null> {
  return (await scanReceipts(file))?.[0] ?? null;
}

/** Todas as notas da imagem (no máximo 6), cada uma limpa e validada. */
export async function scanReceipts(file: { bytes: Buffer; mime: string }): Promise<ReceiptScan[] | null> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return null;
  const ai = new GoogleGenerativeAI(key);
  const content = [{ inlineData: { data: file.bytes.toString("base64"), mimeType: file.mime } }, { text: PROMPT }];
  const attempts = [MODEL, MODEL, FALLBACK_MODEL];
  let lastError: unknown;
  for (let i = 0; i < attempts.length; i++) {
    try {
      const model = ai.getGenerativeModel({
        model: attempts[i],
        generationConfig: { responseMimeType: "application/json", responseSchema: multiSchema, temperature: 0 },
      });
      const result = await model.generateContent(content);
      const raw = JSON.parse(result.response.text()) as { receipts?: Record<string, unknown>[] };
      return (raw.receipts ?? []).slice(0, 6).map(clean);
    } catch (e) {
      lastError = e;
      if (!isTransient(e)) break;
      if (i === 0) await new Promise((r) => setTimeout(r, 1200));
    }
  }
  throw lastError;
}
