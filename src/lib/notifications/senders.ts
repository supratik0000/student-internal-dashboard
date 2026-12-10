import "server-only";
import type { Transporter } from "nodemailer";

export type LiveChannel = "email" | "whatsapp";

// How long to wait for the mail server or WhatsApp before giving up on one message.
const TIMEOUT_MS = 15_000;

const DEFAULT_WHATSAPP_VERSION = "v23.0";

function setting(name: string) {
  return process.env[name]?.trim() || undefined;
}

export function connectionStatus(): Record<LiveChannel, boolean> {
  return {
    email: Boolean(setting("SMTP_HOST") && setting("SMTP_USER") && setting("SMTP_PASS") && setting("SMTP_FROM")),
    whatsapp: Boolean(setting("WHATSAPP_TOKEN") && setting("WHATSAPP_PHONE_ID")),
  };
}

export function connectedChannels() {
  const status = connectionStatus();
  return (Object.keys(status) as LiveChannel[]).filter((channel) => status[channel]);
}

let mailer: Transporter | undefined;

export async function sendEmail(to: string, subject: string, text: string) {
  if (!mailer) {
    // Loaded here so a server with no mail settings never needs it.
    const { default: nodemailer } = await import("nodemailer");
    const port = Number(setting("SMTP_PORT") ?? 587);
    mailer = nodemailer.createTransport({
      host: setting("SMTP_HOST"),
      port,
      secure: port === 465,
      auth: { user: setting("SMTP_USER"), pass: setting("SMTP_PASS") },
      connectionTimeout: TIMEOUT_MS,
      greetingTimeout: TIMEOUT_MS,
      socketTimeout: TIMEOUT_MS,
    });
  }
  await mailer.sendMail({ from: setting("SMTP_FROM"), to, subject, text });
}

type TemplateComponent = { type: string; sub_type?: string; index?: string; parameters: Array<{ type: "text"; text: string }> };

async function postWhatsApp(to: string, template: string, components: TemplateComponent[]) {
  const version = setting("WHATSAPP_API_VERSION") ?? DEFAULT_WHATSAPP_VERSION;
  const response = await fetch(`https://graph.facebook.com/${version}/${setting("WHATSAPP_PHONE_ID")}/messages`, {
    method: "POST",
    cache: "no-store",
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { Authorization: `Bearer ${setting("WHATSAPP_TOKEN")}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to: `91${to}`,
      type: "template",
      template: { name: template, language: { code: setting("WHATSAPP_LANGUAGE") ?? "en" }, components },
    }),
  });
  if (response.ok) return;

  const body = (await response.json().catch(() => null)) as { error?: { message?: string } } | null;
  throw new Error(body?.error?.message ?? `WhatsApp refused the message (status ${response.status}).`);
}

// Sends an approved Meta template. `to` is a 10-digit Indian mobile number.
export async function sendWhatsApp(to: string, template: string, values: string[]) {
  await postWhatsApp(to, template, [{ type: "body", parameters: values.map((text) => ({ type: "text", text })) }]);
}

// ---------------------------------------------------------------- password reset codes

export function smsConnected() {
  return Boolean(setting("FAST2SMS_API_KEY"));
}

// A one-time code by SMS, through Fast2SMS's OTP route, which needs no DLT registration.
// Fast2SMS sets the wording, such as "Your OTP: 123456".
export async function sendSmsCode(to: string, code: string) {
  const response = await fetch(setting("FAST2SMS_URL") ?? "https://www.fast2sms.com/dev/bulkV2", {
    method: "POST",
    cache: "no-store",
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { authorization: setting("FAST2SMS_API_KEY") ?? "", "Content-Type": "application/json" },
    body: JSON.stringify({ route: "otp", variables_values: code, numbers: to }),
  });
  const body = (await response.json().catch(() => null)) as { return?: boolean; message?: unknown } | null;
  if (response.ok && body?.return !== false) return;
  throw new Error(`The SMS could not be sent: ${JSON.stringify(body?.message ?? response.status)}`);
}

// A one-time code on WhatsApp. Meta needs an approved Authentication template, which has
// the code in its text and a copy-code button.
export async function sendWhatsAppCode(to: string, code: string) {
  await postWhatsApp(to, setting("WHATSAPP_CODE_TEMPLATE") ?? "password_code", [
    { type: "body", parameters: [{ type: "text", text: code }] },
    { type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: code }] },
  ]);
}
