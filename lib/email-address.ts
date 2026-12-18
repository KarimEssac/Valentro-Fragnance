const localPart = /^[a-z0-9_+%'-]+(?:\.[a-z0-9_+%'-]+)*$/i;
const domainLabel = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;
const exampleDomains = /(?:^|\.)example\.(?:com|net|org)$/;
const reservedSuffixes = new Set(["example", "localhost", "test"]);

export function normalizeEmail(value: unknown) {
  if (typeof value !== "string") return null;
  const email = value.trim().toLowerCase();
  if (email.length > 254) return null;

  const [local, domain, extra] = email.split("@");
  if (extra !== undefined || !local || local.length > 64 || !domain || !localPart.test(local)) return null;

  const labels = domain.split(".");
  if (labels.length < 2 || !labels.every((label) => domainLabel.test(label))) return null;
  if (labels.at(-1) === "invalid") return null;
  if (process.env.NODE_ENV === "production" &&
      (exampleDomains.test(domain) || reservedSuffixes.has(labels[labels.length - 1]))) return null;
  return email;
}
