import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Switch } from "@/components/ui/switch";
export function PrivacySettings({ userId }: { userId: string }) {
  const qc = useQueryClient();
  const settings = useQuery({ queryKey: ["user-privacy", userId], queryFn: async () => {
    const { data, error } = await supabase.from("user_privacy").select("show_last_seen,show_contact_details").eq("user_id", userId).maybeSingle();
    if (error) throw error;
    return data ?? { show_last_seen: true, show_contact_details: true };
  } });
  const save = useMutation({ mutationFn: async (change: { show_last_seen?: boolean; show_contact_details?: boolean }) => {
    const { error } = await supabase.from("user_privacy").upsert({ user_id: userId, ...settings.data, ...change });
    if (error) throw error;
  }, onSuccess: () => { qc.invalidateQueries({ queryKey: ["user-privacy", userId] }); qc.invalidateQueries({ queryKey: ["premium-contact"] }); toast.success("Privacy updated"); }, onError: error => toast.error(error.message) });
  return <section className="mt-5 border-y border-border px-4 py-5"><h2 className="font-display font-semibold">Privacy settings</h2>{settings.error && <p role="alert">Could not load privacy settings.</p>}<div className="mt-4 space-y-4"><label className="flex items-center justify-between gap-4 text-sm">Show last seen<Switch aria-label="Show last seen" checked={settings.data?.show_last_seen ?? true} disabled={!settings.data || save.isPending} onCheckedChange={value => save.mutate({ show_last_seen: value })} /></label><label className="flex items-center justify-between gap-4 text-sm">Share contact details with Premium members<Switch aria-label="Share contact details" checked={settings.data?.show_contact_details ?? true} disabled={!settings.data || save.isPending} onCheckedChange={value => save.mutate({ show_contact_details: value })} /></label></div></section>;
}