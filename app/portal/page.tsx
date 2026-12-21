import { redirect } from "next/navigation"
import { CustomerDashboard } from "@/components/portal/customer-dashboard"
import { createClient } from "@/lib/supabase/server"
import { createPendingProjectForUser } from "@/lib/supabase/onboarding-project"

export default async function PortalPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect("/login")

  const { data: isAdmin } = await supabase.rpc("is_admin")
  if (isAdmin) redirect("/admin")

  try {
    await createPendingProjectForUser(user)
  } catch (error) {
    console.error("Unable to create the contact-form project:", error)
  }

  const [{ data: profile, error: profileError }, { data: projects, error: projectsError }, { data: invoices, error: invoicesError }] = await Promise.all([
    supabase.from("profiles").select("id,email,display_name,company_name").eq("id", user.id).single(),
    supabase.from("projects").select("id,name,description,status,due_date,updated_at,workflow_stage,approval_status,assigned_team").eq("user_id", user.id).order("created_at", { ascending: false }),
    supabase.from("invoices").select("id,invoice_number,description,amount_cents,status,due_date").eq("user_id", user.id).order("created_at", { ascending: false }),
  ])

  if (profileError || projectsError || invoicesError || !profile) redirect("/login?notice=account")
  const clientProjects = (projects ?? []).map((project) => ({
    ...project,
    status: project.workflow_stage === "approved" || project.workflow_stage === "team_assigned" || project.workflow_stage === "payment"
      ? project.workflow_stage
      : project.workflow_stage === "needs_details"
        ? "on_hold"
        : project.status,
  }))
  return <CustomerDashboard profile={{ ...profile, email: profile.email ?? user.email ?? null }} projects={clientProjects} invoices={invoices ?? []} />
}
