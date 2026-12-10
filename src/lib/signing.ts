import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { appSecret } from "@/lib/env";

function mac(payload: string) {
  const secret = appSecret();
  if (!secret) throw new Error("APP_SECRET is missing from .env");
  return createHmac("sha256", secret).update(payload).digest().subarray(0, 16);
}

// Tamper-proof token for links printed on paper, such as the ID card QR code.
export function signToken(payload: string) {
  const body = Buffer.from(payload, "utf8").toString("base64url");
  return `${body}.${mac(body).toString("base64url")}`;
}

// Returns the payload, or null if the token was changed or isn't valid.
export function verifyToken(token: string) {
  const [body, signature] = token.split(".");
  if (!body || !signature) return null;
  const expected = mac(body);
  const given = Buffer.from(signature, "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  return Buffer.from(body, "base64url").toString("utf8");
}
