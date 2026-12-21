import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { createAdminServiceClient } from "@/lib/supabase/admin-account-management"

type Params = { params: Promise<{ projectId: string }> }

export async function PATCH(request: Request, { params }: Params) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: "Sign in to update a project." }, { status: 401 })

  const { projectId } = await params
  const body = await request.json().catch(() => null) as { name?: unknown; description?: unknown; dueDate?: unknown } | null
  const name = typeof body?.name === "string" ? body.name.trim() : ""
  const description = typeof body?.description === "string" ? body.description.trim() : ""
  const dueDate = typeof body?.dueDate === "string" && body.dueDate ? body.dueDate : null

  if (!name || name.length > 160 || description.length > 1000) {
    return NextResponse.json({ error: "Enter a project name and keep the details under 1,000 characters." }, { status: 400 })
  }

  const admin = createAdminServiceClient()
  const { data: currentProject, error: currentProjectError } = await admin
    .from("projects")
    .select("status,workflow_stage,approval_status")
    .eq("id", projectId)
    .eq("user_id", user.id)
    .maybeSingle()

  if (currentProjectError) return NextResponse.json({ error: "We couldn’t verify this project." }, { status: 503 })
  if (!currentProject) return NextResponse.json({ error: "Project not found." }, { status: 404 })
  if (currentProject.status !== "planning" || (currentProject.workflow_stage && currentProject.workflow_stage !== "request_created") || currentProject.approval_status === "approved") {
    return NextResponse.json({ error: "Project details can only be changed while the project is planning." }, { status: 409 })
  }

  const { data: project, error } = await admin
    .from("projects")
    .update({ name, description, due_date: dueDate, updated_at: new Date().toISOString() })
    .eq("id", projectId)
    .eq("user_id", user.id)
    .select("id,name,description,status,due_date,updated_at,workflow_stage,approval_status,assigned_team")
    .maybeSingle()

  if (error) return NextResponse.json({ error: "We couldn’t update this project." }, { status: 503 })
  if (!project) return NextResponse.json({ error: "Project not found." }, { status: 404 })
  return NextResponse.json({ project })
}
