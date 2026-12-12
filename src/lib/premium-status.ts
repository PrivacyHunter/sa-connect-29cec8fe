export function premiumStatus(until: string | null, now: number) {
  if (!until) return "No subscription";
  const expiry = Date.parse(until);
  if (!Number.isFinite(expiry)) return "Expired";
  if (new Date(until).getFullYear() > 9000) return "Lifetime";
  return expiry > now ? "Active" : "Expired";
}