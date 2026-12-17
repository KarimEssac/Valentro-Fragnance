export function orderContact(snapshot: unknown, fallback: {name: string | null; email: string}) {
  const address = snapshot !== null && typeof snapshot === "object"
    ? snapshot as Record<string, unknown>
    : {};
  const firstName = typeof address.firstName === "string" ? address.firstName : "";
  const lastName = typeof address.lastName === "string" ? address.lastName : "";
  const email = typeof address.email === "string" && address.email ? address.email : fallback.email;
  return {name: [firstName, lastName].filter(Boolean).join(" ") || fallback.name || email, email};
}
