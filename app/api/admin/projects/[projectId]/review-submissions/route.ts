import { NextResponse } from "next/server"
import {
  authorizeAdmin,
  createAdminServiceClient,
  isSameOriginRequest,
} from "@/lib/supabase/admin-account-management"
import { notifyProjectStageTransition } from "@/lib/email/project-stage-notifications"

const MAX_FILES = 50
const MAX_IMAGE_BYTES = 15 * 1024 * 1024
const MAX_VIDEO_BYTES = 250 * 1024 * 1024

const jsonError = (message: string, status: number) =>
  NextResponse.json({ error: message }, { status, headers: { "Cache-Control": "no-store" } })

export async function POST(
  request: Request,
  { params }: { params: Promise<{ projectId: string }> },
) {
  if (!isSameOriginRequest(request)) return jsonError("This request is not allowed.", 403)

  const authorization = await authorizeAdmin()
  if (!authorization.ok) {
    return jsonError(
      "Administrator access is required.",
      authorization.status === 401 ? 401 : authorization.status === 403 ? 403 : 503,
    )
  }

  const { projectId } = await params
  const formData = await request.formData().catch(() => null)
  if (!formData) return jsonError("Choose review files before submitting.", 400)

  const files = formData
    .getAll("files")
    .filter((value): value is File => value instanceof File && value.size > 0)
  if (!files.length) return jsonError("Choose at least one JPG, JPEG, or MP4 file.", 400)
  if (files.length > MAX_FILES) return jsonError(`Choose no more than ${MAX_FILES} files.`, 400)

  for (const file of files) {
    const extension = file.name.split(".").pop()?.toLowerCase()
    const isImage = extension === "jpg" || extension === "jpeg"
    const isVideo = extension === "mp4"
    const invalidMime = (isImage && file.type && file.type !== "image/jpeg") ||
      (isVideo && file.type && file.type !== "video/mp4")
    if ((!isImage && !isVideo) || invalidMime || (isImage && file.size > MAX_IMAGE_BYTES) || (isVideo && file.size > MAX_VIDEO_BYTES)) {
      return jsonError(
        `${file.name} is not supported or is too large. JPG/JPEG files must be 15 MB or smaller and MP4 files must be 250 MB or smaller.`,
        400,
      )
    }
  }

  const admin = createAdminServiceClient()
  const { data: project, error: projectError } = await admin
    .from("projects")
    .select("id,status,workflow_stage")
    .eq("id", projectId)
    .maybeSingle()
  if (projectError) return jsonError("Unable to verify the project.", 503)
  if (!project) return jsonError("Project not found.", 404)
  if (project.status === "complete" || project.workflow_stage === "finished") {
    return jsonError("Completed projects cannot receive new review submissions.", 409)
  }

  const { data: pendingSubmission, error: pendingError } = await admin
    .from("project_review_submissions")
    .select("id")
    .eq("project_id", projectId)
    .eq("status", "pending")
    .maybeSingle()
  if (pendingError) return jsonError("Unable to check existing review submissions.", 503)
  if (pendingSubmission) return jsonError("This project already has a submission awaiting customer review.", 409)

  const { data: revisionRows, error: revisionError } = await admin
    .from("project_review_submissions")
    .select("revision")
    .eq("project_id", projectId)
    .order("revision", { ascending: false })
    .limit(1)
  if (revisionError) return jsonError("Unable to prepare the review revision.", 503)

  const revision = (revisionRows?.[0]?.revision ?? 0) + 1
  const submissionId = crypto.randomUUID()
  const { error: submissionError } = await admin
    .from("project_review_submissions")
    .insert({
      id: submissionId,
      project_id: projectId,
      revision,
      status: "pending",
      submitted_by: authorization.user.id,
    })
  if (submissionError) {
    return jsonError(
      submissionError.code === "23505"
        ? "A review submission was created at the same time. Refresh and try again."
        : "Unable to create the review submission.",
      409,
    )
  }

  const uploadedPaths: string[] = []
  try {
    const fileRows: Array<{
      submission_id: string
      storage_path: string
      original_filename: string
      mime_type: string
      byte_size: number
      display_order: number
    }> = []

    for (const [index, file] of files.entries()) {
      const extension = file.name.split(".").pop()?.toLowerCase() ?? "file"
      const mimeType = extension === "mp4" ? "video/mp4" : "image/jpeg"
      const safeFilename = file.name.replace(/[^a-zA-Z0-9._-]/g, "-")
      const storagePath = `${projectId}/reviews/${submissionId}/${String(index + 1).padStart(3, "0")}-${safeFilename}`
      const { error: uploadError } = await admin.storage
        .from("project-attachments")
        .upload(storagePath, Buffer.from(await file.arrayBuffer()), {
          contentType: mimeType,
          upsert: false,
        })
      if (uploadError) throw uploadError
      uploadedPaths.push(storagePath)
      fileRows.push({
        submission_id: submissionId,
        storage_path: storagePath,
        original_filename: file.name,
        mime_type: mimeType,
        byte_size: file.size,
        display_order: index,
      })
    }

    const { error: filesError } = await admin.from("project_review_files").insert(fileRows)
    if (filesError) throw filesError

    const { error: updateError } = await admin.from("projects").update({
      workflow_stage: "review",
      approval_status: "approved",
      status: "review",
      review_attachment_path: uploadedPaths[0],
      review_attachment_name: files.length === 1 ? files[0].name : `${files.length} review files`,
      customer_review_status: "pending",
      customer_review_reason: null,
      updated_at: new Date().toISOString(),
    }).eq("id", projectId)
    if (updateError) throw updateError

    const { error: activityError } = await admin.from("project_updates").insert({
      project_id: projectId,
      review_submission_id: submissionId,
      actor_user_id: authorization.user.id,
      update_type: "review_submission",
      title: `Review submission ${revision} sent to customer`,
      message: `${files.length} file${files.length === 1 ? "" : "s"} submitted for customer review.`,
    })
    if (activityError) throw activityError

    await notifyProjectStageTransition({ projectId, previousStage: project.workflow_stage, nextStage: "review", siteUrl: new URL(request.url).origin })

    return NextResponse.json({
      submission: { id: submissionId, revision, status: "pending", fileCount: files.length },
    }, { headers: { "Cache-Control": "no-store" } })
  } catch (error) {
    await admin.from("project_review_submissions").delete().eq("id", submissionId)
    for (const path of uploadedPaths) {
      await admin.storage.from("project-attachments").remove([path])
    }
    console.error("Unable to create project review submission:", error)
    return jsonError("The review files could not be submitted. Nothing was sent to the customer.", 503)
  }
}
