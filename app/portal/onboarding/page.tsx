import { redirect } from "next/navigation"
import { createClient } from "@/lib/supabase/server"
import { InquiryOnboardingForm } from "@/components/portal/inquiry-onboarding-form"

export default async function PortalOnboardingPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect("/login")
  const { data: inquiry } = await supabase.from("inquiries").select("id,full_name,business_name,service,description,budget,status,project_id").eq("user_id", user.id).eq("status", "accepted").is("project_id", null).order("created_at", { ascending: false }).limit(1).maybeSingle()
  if (!inquiry) redirect("/portal")
  return <InquiryOnboardingForm inquiry={inquiry} />
}
