import {normalizeEmail} from "@/lib/email-address";

const supportedNewsletterDomains = new Set([
  "gmail.com", "googlemail.com",
  "outlook.com", "hotmail.com", "live.com", "msn.com",
  "yahoo.com", "yahoo.co.uk", "ymail.com", "rocketmail.com",
  "icloud.com", "me.com", "mac.com",
  "aol.com", "proton.me", "protonmail.com", "protonmail.ch", "pm.me",
  "fastmail.com", "gmx.com", "gmx.de", "gmx.net", "mail.com", "zoho.com"
]);

export function validateNewsletterEmail(value: unknown) {
  const email = normalizeEmail(value);
  if (!email) return {error: "invalid_email"} as const;

  const [local, domain] = email.split("@");
  if (!supportedNewsletterDomains.has(domain)) return {error: "unsupported_provider"} as const;

  const gmail = domain === "gmail.com" || domain === "googlemail.com";
  const mailbox = gmail ? local.split("+")[0].replaceAll(".", "") + "@gmail.com" : email;
  return {email, mailbox} as const;
}

export const newsletterConfirmationDurationMs = 24 * 60 * 60_000;
