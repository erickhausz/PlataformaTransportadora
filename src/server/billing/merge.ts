import "server-only";
import { PDFDocument } from "pdf-lib";

export type MergePart = { bytes: Buffer | Uint8Array; mime: string; name: string };

// Carta americana em pontos (8,5 × 11 pol)
const LETTER: [number, number] = [612, 792];
const MARGIN = 24;

/**
 * Junta PDFs e fotos num único PDF, na ordem recebida. Foto (JPEG/PNG) vira uma página
 * Letter com a imagem ajustada à margem. Formatos que o pdf-lib não lê (WebP, HEIC) ou PDFs
 * protegidos são pulados e devolvidos em `skipped`, para a tela avisar.
 */
export async function mergeDocuments(parts: MergePart[]) {
  const out = await PDFDocument.create();
  const skipped: string[] = [];

  for (const part of parts) {
    try {
      if (part.mime === "application/pdf") {
        const src = await PDFDocument.load(part.bytes, { ignoreEncryption: true });
        const pages = await out.copyPages(src, src.getPageIndices());
        pages.forEach((p) => out.addPage(p));
        continue;
      }
      if (part.mime !== "image/jpeg" && part.mime !== "image/png") {
        skipped.push(part.name);
        continue;
      }
      const img = part.mime === "image/png" ? await out.embedPng(part.bytes) : await out.embedJpg(part.bytes);
      // Foto deitada ganha página deitada: aproveita melhor a folha
      const [w, h] = img.width > img.height ? [LETTER[1], LETTER[0]] : LETTER;
      const page = out.addPage([w, h]);
      const scale = Math.min((w - MARGIN * 2) / img.width, (h - MARGIN * 2) / img.height, 1.5);
      const dw = img.width * scale;
      const dh = img.height * scale;
      page.drawImage(img, { x: (w - dw) / 2, y: (h - dh) / 2, width: dw, height: dh });
    } catch {
      skipped.push(part.name);
    }
  }

  return { pdf: Buffer.from(await out.save()), skipped };
}
