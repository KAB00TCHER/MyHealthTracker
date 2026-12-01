
import { authenticate, method } from "./_lib/auth.js";

export default async function handler(req, res) {
  if (!method(req, res, "POST")) return;

  const auth = await authenticate(req, res);
  if (!auth) return;

  try {
    const { fileName, pdfBase64 } = req.body || {};

    if (
      typeof pdfBase64 !== "string" ||
      pdfBase64.length > 4_000_000 ||
      !/^[A-Za-z0-9+/]+={0,2}$/.test(pdfBase64)
    ) {
      return res.status(400).json({
        ok: false,
        error: "INVALID_PDF"
      });
    }

    const pdf = Buffer.from(pdfBase64, "base64");

    if (
      !pdf.length ||
      pdf.length > 3 * 1024 * 1024 ||
      pdf.subarray(0, 5).toString() !== "%PDF-"
    ) {
      return res.status(400).json({
        ok: false,
        error: "INVALID_PDF"
      });
    }

    const safeName = String(fileName || "otchet.pdf")
      .replace(/[^a-zA-Z0-9._-]/g, "_")
      .slice(0, 100);

    const form = new FormData();

    form.append("chat_id", String(auth.id));
    form.append("caption", "Отчёт о самочувствии");
    form.append(
      "document",
      new Blob([pdf], { type: "application/pdf" }),
      safeName
    );

    const response = await fetch(
      `https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/sendDocument`,
      {
        method: "POST",
        body: form
      }
    );

    const result = await response.json();

    if (!response.ok || !result.ok) {
      console.error("PDF Telegram error:", result.description);

      return res.status(502).json({
        ok: false,
        error: "TELEGRAM_SEND_FAILED"
      });
    }

    return res.status(200).json({ ok: true });

  } catch (error) {
    console.error("PDF export error:", error.message);

    return res.status(500).json({
      ok: false,
      error: "PDF_EXPORT_FAILED"
    });
  }
}
