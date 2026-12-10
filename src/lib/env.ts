import "server-only";

// The app's own settings from .env, read in one place. Values are read each time they are
// used, so a change to .env applies after the app restarts, as before.
//
// Not here: Next.js's own variables (NODE_ENV, NEXT_RUNTIME, NEXT_PHASE), and DATABASE_URL,
// which src/db/index.ts reads itself because the npm run db:* scripts load that file outside
// Next.js, where this server-only module can't be imported.

export type SenderSetting =
  | "SMTP_HOST"
  | "SMTP_PORT"
  | "SMTP_USER"
  | "SMTP_PASS"
  | "SMTP_FROM"
  | "WHATSAPP_TOKEN"
  | "WHATSAPP_PHONE_ID"
  | "WHATSAPP_LANGUAGE"
  | "WHATSAPP_API_VERSION"
  | "WHATSAPP_CODE_TEMPLATE"
  | "FAST2SMS_API_KEY"
  // Not in .env.example: points SMS codes at a stand-in service when testing.
  | "FAST2SMS_URL";

// Email, WhatsApp and SMS settings. Blank counts as not set.
export function senderSetting(name: SenderSetting) {
  return process.env[name]?.trim() || undefined;
}

// Used exactly as written: trimming it would change the signature on ID cards already printed.
export function appSecret() {
  return process.env.APP_SECRET;
}

// The public address printed into QR codes, or "" when not set.
export function appUrl() {
  return process.env.APP_URL?.trim() ?? "";
}

// Undefined means the uploads folder inside the app (lib/files.ts works that out).
export function uploadDirSetting() {
  return process.env.UPLOAD_DIR;
}

const EMAIL_SETTINGS: SenderSetting[] = ["SMTP_HOST", "SMTP_USER", "SMTP_PASS", "SMTP_FROM"];
const WHATSAPP_SETTINGS: SenderSetting[] = ["WHATSAPP_TOKEN", "WHATSAPP_PHONE_ID"];

// Checked once when the server starts (src/instrumentation.ts). These are logged, not fatal:
// most screens still work without them.
export function settingsProblems(): string[] {
  const problems: string[] = [];
  if (!process.env.DATABASE_URL?.trim()) problems.push("DATABASE_URL is missing from .env. Nothing can be loaded or saved.");
  if (!appSecret()) problems.push("APP_SECRET is missing from .env. ID cards and their QR check page will not work.");

  for (const [label, names] of [
    ["Email", EMAIL_SETTINGS],
    ["WhatsApp", WHATSAPP_SETTINGS],
  ] as const) {
    const missing = names.filter((name) => !senderSetting(name));
    if (missing.length > 0 && missing.length < names.length) {
      problems.push(`${label} is only partly set up in .env. Missing: ${missing.join(", ")}. Its messages stay in the queue until all are set.`);
    }
  }
  return problems;
}
