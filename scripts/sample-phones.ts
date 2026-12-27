// Mobile numbers for the made-up accounts. The first 7 digits are kept in .env, so the
// login numbers are never published with the code.
export function samplePhones(setting: "SEED_PHONE_PREFIX" | "DEMO_PHONE_PREFIX") {
  const prefix = process.env[setting]?.trim() ?? "";
  if (!/^[6-9]\d{6}$/.test(prefix)) {
    throw new Error(`${setting} is missing from .env. Set it to 7 digits starting with 6, 7, 8 or 9.`);
  }
  return (n: number) => prefix + String(n).padStart(3, "0");
}
