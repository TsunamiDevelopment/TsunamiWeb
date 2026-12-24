import { AccountSetupForm } from "@/components/portal/account-setup-form"
import { redirect } from "next/navigation"
import { createClient } from "@/lib/supabase/server"

export default async function AccountSetupPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect("/login?notice=confirmation&reason=invalid")
  const { data: profile } = await supabase
    .from("profiles")
    .select("display_name,company_name")
    .eq("id", user.id)
    .maybeSingle()
  const invitationMessage = typeof user.user_metadata?.invitation_message === "string"
    ? user.user_metadata.invitation_message.trim().slice(0, 2000)
    : ""
  return <AccountSetupForm invitationMessage={invitationMessage} initialName={profile?.display_name ?? user.user_metadata?.display_name ?? ""} initialCompany={profile?.company_name ?? user.user_metadata?.company_name ?? ""} />
}
