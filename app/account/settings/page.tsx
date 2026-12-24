import { redirect } from "next/navigation"
import { AccountSettingsPage } from "@/components/portal/account-settings-page"
import { createClient } from "@/lib/supabase/server"

export default async function AccountSettingsRoute() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect("/login")
  const [{ data: profile }, { data: isAdmin }] = await Promise.all([
    supabase.from("profiles").select("display_name,company_name,email").eq("id", user.id).maybeSingle(),
    supabase.rpc("is_admin"),
  ])
  if (!profile) redirect("/login?notice=account")
  return <AccountSettingsPage userId={user.id} email={profile.email ?? user.email ?? ""} initialName={profile.display_name ?? ""} initialCompany={profile.company_name ?? ""} isAdmin={Boolean(isAdmin)} />
}
