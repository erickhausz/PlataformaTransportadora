import "server-only";

/**
 * Envio de e-mail pela API do Resend (https://resend.com). Configure na Vercel:
 * RESEND_API_KEY e RESEND_FROM (ex.: "CSL Deliveries <no-reply@cslanes.com>", domínio verificado).
 */
export const emailEnabled = () => !!process.env.RESEND_API_KEY && !!process.env.RESEND_FROM;

export async function sendEmail(to: string, subject: string, html: string, text: string) {
  if (!emailEnabled()) return false;
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: process.env.RESEND_FROM, to: [to], subject, html, text }),
    signal: AbortSignal.timeout(10_000),
  }).catch(() => null);
  if (!res?.ok) {
    console.error("[email] send failed", res?.status ?? "network");
    return false;
  }
  return true;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** E-mail simples com um botão (convite e redefinição de senha), em inglês, português e espanhol. */
export function actionEmail(opts: { title: string; body: string; button: string; url: string; footer: string }) {
  const html = `<!doctype html><html><body style="margin:0;background:#f8fafc;font-family:Arial,Helvetica,sans-serif;color:#0f172a">
  <div style="max-width:520px;margin:24px auto;background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:28px">
    <h1 style="font-size:20px;margin:0 0 12px">${esc(opts.title)}</h1>
    <p style="font-size:14px;line-height:1.6;margin:0 0 20px">${esc(opts.body)}</p>
    <a href="${esc(opts.url)}" style="display:inline-block;background:#16254b;color:#fff;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:bold;font-size:14px">${esc(opts.button)}</a>
    <p style="font-size:12px;color:#64748b;margin:20px 0 0;line-height:1.5">${esc(opts.footer)}</p>
  </div></body></html>`;
  return { html, text: `${opts.title}\n\n${opts.body}\n\n${opts.url}\n\n${opts.footer}` };
}
