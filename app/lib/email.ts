import "server-only";

type CargoEmailInput = {
  to: string;
  subject: string;
  heading: string;
  body: string;
  actionLabel?: string;
  actionUrl?: string;
};

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function getEmailBaseUrl(request: Request) {
  const configuredUrl = process.env.APP_BASE_URL;
  if (!configuredUrl && process.env.NODE_ENV === "production") {
    throw new Error("APP_BASE_URL must be configured before sending account links.");
  }

  const url = new URL(configuredUrl ?? request.url);
  if (!["http:", "https:"].includes(url.protocol)) {
    throw new Error("APP_BASE_URL must use HTTP or HTTPS.");
  }
  if (process.env.NODE_ENV === "production" && url.protocol !== "https:") {
    throw new Error("APP_BASE_URL must use HTTPS in production.");
  }
  return url.origin;
}

export async function sendCargoEmail(input: CargoEmailInput) {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.RESEND_FROM_EMAIL;
  if (!apiKey || !from) {
    throw new Error("Email delivery is not configured. Set RESEND_API_KEY and RESEND_FROM_EMAIL.");
  }

  const body = escapeHtml(input.body);
  const actionUrl = input.actionUrl ? new URL(input.actionUrl) : null;
  const html = `<!doctype html><html><body style="margin:0;background:#f4f5f7;font-family:Arial,sans-serif;color:#20242b"><div style="max-width:560px;margin:32px auto;padding:32px;background:#fff;border:1px solid #e6e8eb;border-radius:16px"><p style="margin:0 0 24px;color:#58606b;font-size:12px;font-weight:700;letter-spacing:1px">CARGO360 · SILVA VALLEY TECHNOLOGIES</p><h1 style="margin:0 0 16px;font-size:22px">${escapeHtml(input.heading)}</h1><p style="margin:0;color:#505762;font-size:15px;line-height:1.65;white-space:pre-line">${body}</p>${actionUrl && input.actionLabel ? `<p style="margin:26px 0"><a href="${escapeHtml(actionUrl.toString())}" style="display:inline-block;padding:12px 18px;border-radius:999px;background:#20242b;color:#fff;text-decoration:none;font-size:14px;font-weight:700">${escapeHtml(input.actionLabel)}</a></p><p style="color:#777f89;font-size:12px;line-height:1.6">If the button does not work, copy this link into your browser:<br><a href="${escapeHtml(actionUrl.toString())}" style="color:#384c67;word-break:break-all">${escapeHtml(actionUrl.toString())}</a></p>` : ""}<hr style="border:0;border-top:1px solid #eceef0;margin:24px 0"><p style="margin:0;color:#868d96;font-size:11px">This is an automated message from Cargo360. Please do not reply to this email.</p></div></body></html>`;
  const text = [
    input.heading,
    "",
    input.body,
    ...(actionUrl && input.actionLabel ? ["", `${input.actionLabel}: ${actionUrl.toString()}`] : []),
    "",
    "Cargo360 · Silva Valley Technologies",
  ].join("\n");

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: [input.to],
      subject: input.subject,
      html,
      text,
    }),
    cache: "no-store",
  });
  if (!response.ok) {
    throw new Error(`Resend rejected the email request with status ${response.status}.`);
  }
}
