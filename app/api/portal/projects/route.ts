import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { createAdminServiceClient } from "@/lib/supabase/admin-account-management"
import { notifyProjectStageTransition } from "@/lib/email/project-stage-notifications"

export async function POST(request: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: "Sign in to request a project." }, { status: 401 })

  const body = await request.json().catch(() => null) as { name?: unknown; description?: unknown; dueDate?: unknown; inquiryId?: unknown } | null
  const name = typeof body?.name === "string" ? body.name.trim() : ""
  const description = typeof body?.description === "string" ? body.description.trim() : ""
  const dueDate = typeof body?.dueDate === "string" && body.dueDate ? body.dueDate : null
  const inquiryId = typeof body?.inquiryId === "string" ? body.inquiryId : null
  if (!name || !description || name.length > 160 || description.length > 1000) return NextResponse.json({ error: "Enter a project name and description." }, { status: 400 })

  const admin = createAdminServiceClient()
  const { data: project, error } = await admin.from("projects").insert({ user_id: user.id, name, description, status: "planning", workflow_stage: "request_created", approval_status: "pending", due_date: dueDate }).select("id,name,description,status,due_date,updated_at,workflow_stage,approval_status,assigned_team").single()
  if (error || !project) return NextResponse.json({ error: "We couldn’t start the project request." }, { status: 503 })
  if (inquiryId) {
    const { error: inquiryError } = await admin.from("inquiries").update({ project_id: project.id, converted_at: new Date().toISOString(), user_id: user.id, updated_at: new Date().toISOString() }).eq("id", inquiryId).eq("user_id", user.id)
    if (inquiryError) return NextResponse.json({ project, error: "The project was created, but the inquiry could not be linked." }, { status: 201 })
  }
  console.info("Project request created; triggering Request Created notification", {
    projectId: project.id,
    userId: user.id,
  })
  try {
    const notification = await notifyProjectStageTransition({ projectId: project.id, previousStage: null, nextStage: "request_created", siteUrl: new URL(request.url).origin })
    return NextResponse.json({ project, notification }, { status: 201 })
  } catch (notificationError) {
    console.error("Project request created but Request Created notification failed", {
      projectId: project.id,
      error: notificationError instanceof Error ? notificationError.message : "Unknown notification error",
    })
    return NextResponse.json({ project, notification: { status: "failed", error: "The request was created, but its notification could not be recorded." } }, { status: 201 })
  }
}
