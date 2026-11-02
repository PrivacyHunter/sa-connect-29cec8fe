import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { canManageAccount, type ManagementRole } from "@/lib/management-rules";
type Member = { id: string; email: string; role: ManagementRole | undefined; premium_until: string | null };
export function PremiumMembers({ users, role, actorId, busy, search, onChange }: { users: Member[]; role: ManagementRole; actorId: string; busy: boolean; search: string; onChange: (id: string, months: number) => void }) {
  const [months, setMonths] = useState(1);
  const [filter, setFilter] = useState("subscribers");
  const shown = users.filter(u => u.email.toLowerCase().includes(search.toLowerCase()) && (filter === "all" || !!u.premium_until));
  return <section><div className="flex flex-wrap items-end gap-4 border-b border-border pb-4"><label className="space-y-1 text-sm">Members<select aria-label="Premium member filter" className="ml-2 rounded-md border border-input bg-background p-2" value={filter} onChange={e => setFilter(e.target.value)}><option value="subscribers">Subscriptions</option><option value="all">All members</option></select></label><label className="text-sm">Grant months<Input aria-label="Premium months" type="number" min={1} max={24} value={months} onChange={e => setMonths(Number(e.target.value))} className="mt-1 w-24" /></label></div><div className="divide-y divide-border">{shown.map(u => {
    const active = !!u.premium_until && Date.parse(u.premium_until) > Date.now();
    const permanent = !!u.premium_until && new Date(u.premium_until).getFullYear() > 9000;
    const permitted = canManageAccount(role, u.role ?? null, u.id === actorId);
    return <div key={u.id} className="flex flex-wrap items-center justify-between gap-4 py-4"><div><p className="break-all font-medium">{u.email}</p><p className="mt-1 text-sm text-muted-foreground">{permanent ? "Lifetime" : active ? "Active" : u.premium_until ? "Expired" : "No subscription"} · {permanent ? "No expiry" : u.premium_until ? `Expires ${new Date(u.premium_until).toLocaleString()}` : "—"}</p></div><div className="flex gap-2"><Button size="sm" disabled={busy || !permitted || permanent || !Number.isInteger(months) || months < 1 || months > 24} onClick={() => onChange(u.id, months)}>{active ? "Extend access" : "Grant access"}</Button><Button size="sm" variant="destructive" disabled={busy || !permitted || permanent || !u.premium_until} onClick={() => { if (window.confirm(`Revoke Premium for ${u.email}?`)) onChange(u.id, 0); }}>Revoke</Button></div></div>;
  })}{!shown.length && <p className="py-8 text-center text-muted-foreground">No subscriptions found.</p>}</div></section>;
}