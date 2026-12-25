import { NextResponse } from "next/server"
import nodemailer from "nodemailer"
import { authorizePermission, createAdminServiceClient } from "@/lib/supabase/admin-account-management"

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const statuses = new Set(["new", "contacted", "in_discussion", "accepted", "declined"])
const escapeHtml = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#039;")

export async function PATCH(request: Request, context: { params: Promise<{ inquiryId: string }> }) {
  const authorization = await authorizePermission("inquiries.update")
  if (!authorization.ok) return NextResponse.json({ error: authorization.status === 401 ? "Sign in to continue." : "Administrator access is required." }, { status: authorization.status })
  const { inquiryId } = await context.params
  if (!uuidPattern.test(inquiryId)) return NextResponse.json({ error: "Invalid inquiry identifier." }, { status: 400 })
  const body = await request.json().catch(() => null) as Record<string, unknown> | null
  const status = typeof body?.status === "string" ? body.status : undefined
  const internalNotes = typeof body?.internalNotes === "string" ? body.internalNotes.trim().slice(0, 5000) : undefined
  const responseMessage = typeof body?.responseMessage === "string" ? body.responseMessage.trim().slice(0, 4000) : undefined
  const sendResponse = body?.sendResponse === true
  if (status && !statuses.has(status)) return NextResponse.json({ error: "Choose a valid inquiry status." }, { status: 400 })
  if (!status && internalNotes === undefined && responseMessage === undefined) return NextResponse.json({ error: "No inquiry changes were provided." }, { status: 400 })
  if (sendResponse && !responseMessage) return NextResponse.json({ error: "Write a response before sending it." }, { status: 400 })
  if (sendResponse) {
    const { data: canRespond, error: responsePermissionError } = await authorization.session.rpc("has_permission", { required_permission: "inquiries.respond" })
    if (responsePermissionError) return NextResponse.json({ error: "Unable to verify response permissions." }, { status: 503 })
    if (!canRespond) return NextResponse.json({ error: "You do not have permission to send inquiry responses." }, { status: 403 })
  }

  try {
    const admin = createAdminServiceClient()
    const { data: inquiry, error: lookupError } = await admin.from("inquiries").select("*").eq("id", inquiryId).maybeSingle()
    if (lookupError || !inquiry) return NextResponse.json({ error: "Inquiry not found." }, { status: 404 })
    const updates = {
      ...(status ? { status } : {}),
      ...(internalNotes !== undefined ? { internal_notes: internalNotes } : {}),
      ...(responseMessage !== undefined ? { response_message: responseMessage } : {}),
      updated_at: new Date().toISOString(),
    }
    const { data: updated, error } = await admin.from("inquiries").update(updates).eq("id", inquiryId).select("*").single()
    if (error) return NextResponse.json({ error: "Unable to update the inquiry." }, { status: 503 })

    if (sendResponse && responseMessage) {
      const transporter = nodemailer.createTransport({ host: process.env.ZOHOMAIL_SMTP_HOST ?? "smtp.zoho.com", port: Number(process.env.ZOHOMAIL_SMTP_PORT ?? 465), secure: true, auth: { user: process.env.ZOHOMAIL_USER, pass: process.env.ZOHOMAIL_PASS } })
      await transporter.sendMail({
        from: process.env.PROJECT_NOTIFICATION_FROM || process.env.ZOHOMAIL_USER,
        to: inquiry.email,
        subject: "A message from Tsunami Development",
        html: `<p>Hi ${escapeHtml(inquiry.full_name)},</p><p>${escapeHtml(responseMessage).replace(/\n/g, "<br>")}</p><p>Best,<br>Tsunami Development</p>`,
      })
    }
    return NextResponse.json({ inquiry: updated })
  } catch {
    return NextResponse.json({ error: "Unable to update the inquiry." }, { status: 503 })
  }
}
