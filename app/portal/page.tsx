import { redirect } from "next/navigation"
import { CustomerDashboard } from "@/components/portal/customer-dashboard"
import { createClient } from "@/lib/supabase/server"

export default async function PortalPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect("/login")

  const { data: isAdmin } = await supabase.rpc("is_admin")
  if (isAdmin) redirect("/admin")

  const [{ data: profile, error: profileError }, { data: projects, error: projectsError }, { data: invoices, error: invoicesError }] = await Promise.all([
    supabase.from("profiles").select("id,email,display_name,company_name").eq("id", user.id).single(),
    supabase.from("projects").select("id,name,description,status,due_date").eq("user_id", user.id).order("created_at", { ascending: false }),
    supabase.from("invoices").select("id,invoice_number,description,amount_cents,status,due_date").eq("user_id", user.id).order("created_at", { ascending: false }),
  ])

  if (profileError || projectsError || invoicesError || !profile) redirect("/login?notice=account")
  return <CustomerDashboard profile={{ ...profile, email: profile.email ?? user.email ?? null }} projects={projects ?? []} invoices={invoices ?? []} />
}
