import "server-only";
import { GoogleGenerativeAI, SchemaType, type ResponseSchema } from "@google/generative-ai";

/**
 * Leitura de Rate Confirmation (PDF ou foto do broker) com o Google Gemini.
 * Mesmo padrão do leitor de recibos: arquivo direto no modelo, resposta em JSON no esquema
 * abaixo, modelo reserva quando o principal está sobrecarregado. Nada é inventado: campos
 * ilegíveis voltam nulos e o usuário completa na revisão.
 */
const MODEL = process.env.GEMINI_MODEL || "gemini-3.5-flash";
const FALLBACK_MODEL = "gemini-3.5-flash-lite";
const isTransient = (e: unknown) => /\b(429|500|503)\b|overloaded|high demand|unavailable/i.test((e as Error)?.message ?? "");

export type RateConStop = { address: string | null; city: string | null; state: string | null; zip: string | null; date: string | null; time: string | null };
export type RateConScan = {
  brokerName: string | null;
  loadNumber: string | null;
  grossRate: number | null;
  pickup: RateConStop;
  delivery: RateConStop;
  weightLbs: number | null;
  commodity: string | null;
  equipment: string | null;
  confidence: number | null;
};

const stop: ResponseSchema = {
  type: SchemaType.OBJECT,
  properties: {
    address: { type: SchemaType.STRING, nullable: true, description: "Facility name and street address, e.g. 'Walmart DC 6094, 1200 Industrial Blvd'" },
    city: { type: SchemaType.STRING, nullable: true },
    state: { type: SchemaType.STRING, nullable: true, description: "Two-letter US state code" },
    zip: { type: SchemaType.STRING, nullable: true },
    date: { type: SchemaType.STRING, nullable: true, description: "Appointment date YYYY-MM-DD" },
    time: { type: SchemaType.STRING, nullable: true, description: "Appointment time or window as printed, e.g. '08:00' or '08:00-14:00' or 'FCFS 07:00-15:00'" },
  },
};

const schema: ResponseSchema = {
  type: SchemaType.OBJECT,
  properties: {
    brokerName: { type: SchemaType.STRING, nullable: true, description: "Broker/shipper company issuing the rate confirmation, e.g. TQL, C.H. Robinson, Coyote" },
    loadNumber: { type: SchemaType.STRING, nullable: true, description: "Broker load / order / reference number (prefer the main Load #)" },
    grossRate: { type: SchemaType.NUMBER, nullable: true, description: "Total carrier pay in USD (all-in linehaul + fuel + listed accessorials)" },
    pickup: stop,
    delivery: stop,
    weightLbs: { type: SchemaType.NUMBER, nullable: true, description: "Total weight in pounds" },
    commodity: { type: SchemaType.STRING, nullable: true, description: "Commodity / freight description, e.g. 'Dry grocery', 'Frozen chicken'" },
    equipment: { type: SchemaType.STRING, nullable: true, description: "Required equipment, e.g. 53' Dry Van, Reefer, Flatbed" },
    confidence: { type: SchemaType.NUMBER, nullable: true, description: "0 to 1, how legible and certain the extraction is" },
  },
  required: ["pickup", "delivery"],
};

const PROMPT = `You are reading a US freight broker RATE CONFIRMATION (carrier load tender) for a trucking company.
Extract the fields of the JSON schema. Rules:
- grossRate is the TOTAL amount the carrier will be paid (carrier pay / total rate), in USD, not per-mile.
- pickup is the FIRST pickup/shipper stop; delivery is the LAST delivery/consignee stop.
- Dates as YYYY-MM-DD; keep appointment times/windows as printed (24h preferred).
- state must be a 2-letter US code. Unknown values must be null. Never invent numbers or addresses.`;

const US_STATES = new Set(
  "AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY".split(" "),
);

const str = (v: unknown, max = 160) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
const pos = (v: unknown) => {
  const n = typeof v === "string" ? Number(v.replace(/[$,\s]/g, "")) : Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
};

function cleanStop(raw: unknown): RateConStop {
  const s = (raw ?? {}) as Record<string, unknown>;
  const state = str(s.state)?.toUpperCase().slice(0, 2) ?? null;
  const date = typeof s.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s.date) ? s.date : null;
  return { address: str(s.address, 200), city: str(s.city, 80), state: state && US_STATES.has(state) ? state : null, zip: str(s.zip, 10), date, time: str(s.time, 40) };
}

function clean(raw: Record<string, unknown>): RateConScan {
  const rate = pos(raw.grossRate);
  const weight = pos(raw.weightLbs);
  return {
    brokerName: str(raw.brokerName, 120),
    loadNumber: str(raw.loadNumber, 60),
    grossRate: rate === null ? null : Math.round(rate * 100) / 100,
    pickup: cleanStop(raw.pickup),
    delivery: cleanStop(raw.delivery),
    weightLbs: weight === null ? null : Math.round(weight),
    commodity: str(raw.commodity, 120),
    equipment: str(raw.equipment, 60),
    confidence: typeof raw.confidence === "number" ? Math.max(0, Math.min(1, raw.confidence)) : null,
  };
}

export async function scanRateCon(file: { bytes: Buffer; mime: string }): Promise<RateConScan | null> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return null;
  const ai = new GoogleGenerativeAI(key);
  const content = [{ inlineData: { data: file.bytes.toString("base64"), mimeType: file.mime } }, { text: PROMPT }];
  const attempts = [MODEL, MODEL, FALLBACK_MODEL];
  let lastError: unknown;
  for (let i = 0; i < attempts.length; i++) {
    try {
      const model = ai.getGenerativeModel({ model: attempts[i], generationConfig: { responseMimeType: "application/json", responseSchema: schema, temperature: 0 } });
      const result = await model.generateContent(content);
      return clean(JSON.parse(result.response.text()) as Record<string, unknown>);
    } catch (e) {
      lastError = e;
      if (!isTransient(e)) break;
      if (i === 0) await new Promise((r) => setTimeout(r, 1200));
    }
  }
  throw lastError;
}
