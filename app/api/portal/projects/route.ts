import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { createAdminServiceClient } from "@/lib/supabase/admin-account-management"

export async function POST(request: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: "Sign in to request a project." }, { status: 401 })

  const body = await request.json().catch(() => null) as { name?: unknown; description?: unknown; dueDate?: unknown } | null
  const name = typeof body?.name === "string" ? body.name.trim() : ""
  const description = typeof body?.description === "string" ? body.description.trim() : ""
  const dueDate = typeof body?.dueDate === "string" && body.dueDate ? body.dueDate : null
  if (!name || !description || name.length > 160 || description.length > 1000) return NextResponse.json({ error: "Enter a project name and description." }, { status: 400 })

  const admin = createAdminServiceClient()
  const { data: project, error } = await admin.from("projects").insert({ user_id: user.id, name, description, status: "planning", workflow_stage: "request_created", approval_status: "pending", due_date: dueDate }).select("id,name,description,status,due_date,updated_at,workflow_stage,approval_status,assigned_team").single()
  if (error || !project) return NextResponse.json({ error: "We couldn’t start the project request." }, { status: 503 })
  return NextResponse.json({ project }, { status: 201 })
}
