import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { createAdminServiceClient } from "@/lib/supabase/admin-account-management"
import { notifyProjectStageTransition } from "@/lib/email/project-stage-notifications"

type Context = { params: Promise<{ projectId: string }> }

export async function POST(request: Request, { params }: Context) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: "Sign in to respond to this project." }, { status: 401 })

  const { projectId } = await params
  const body = await request.json().catch(() => null) as { message?: unknown; attachmentPath?: unknown; attachmentName?: unknown } | null
  const message = typeof body?.message === "string" ? body.message.trim() : ""
  const attachmentPath = typeof body?.attachmentPath === "string" ? body.attachmentPath : null
  const attachmentName = typeof body?.attachmentName === "string" ? body.attachmentName : null
  if (!message || message.length > 2000) return NextResponse.json({ error: "Enter a response up to 2,000 characters." }, { status: 400 })
  if (attachmentPath && !attachmentPath.startsWith(`${projectId}/`)) return NextResponse.json({ error: "The attachment does not belong to this project." }, { status: 400 })

  const admin = createAdminServiceClient()
  const { data: project } = await admin.from("projects").select("id,workflow_stage,approval_status,status").eq("id", projectId).eq("user_id", user.id).maybeSingle()
  if (!project) return NextResponse.json({ error: "Project not found." }, { status: 404 })
  if (project.status === "complete" || project.workflow_stage === "finished") {
    return NextResponse.json({ error: "Communication is closed because this project is complete." }, { status: 409 })
  }

  const { error: updateError } = await admin.from("project_updates").insert({ project_id: projectId, actor_user_id: user.id, update_type: "client_response", title: "Client response", message, attachment_path: attachmentPath, attachment_name: attachmentName })
  if (updateError) return NextResponse.json({ error: "Your response could not be saved." }, { status: 503 })

  const needsDetails =
    project.workflow_stage === "needs_details" ||
    project.approval_status === "needs_details" ||
    project.status === "on_hold"

  if (needsDetails) {
    const { error: projectError } = await admin
      .from("projects")
      .update({
        workflow_stage: "request_created",
        approval_status: "pending",
        status: "planning",
        updated_at: new Date().toISOString(),
      })
      .eq("id", projectId)
      .eq("user_id", user.id)

    if (projectError) {
      return NextResponse.json(
        { error: "The message was saved, but the project status could not be reset." },
        { status: 503 },
      )
    }
    await notifyProjectStageTransition({ projectId, previousStage: project.workflow_stage, nextStage: "request_created", siteUrl: new URL(request.url).origin })
  }

  return NextResponse.json({ success: true })
}
