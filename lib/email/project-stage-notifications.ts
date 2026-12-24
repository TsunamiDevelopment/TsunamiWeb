import "server-only"

import nodemailer from "nodemailer"
import { createAdminServiceClient } from "@/lib/supabase/admin-account-management"

type Stage =
  | "request_created"
  | "approved"
  | "team_assigned"
  | "in_progress"
  | "review"
  | "payment"
  | "finished"

const stageContent: Record<
  Stage,
  {
    subject: string
    title: string
    message: string
    button: string
    statusLabel: string
    statusColor: string
  }
> = {
  request_created: {
    subject: "We've received your project request!",
    title: "Your project journey starts here.",
    message:
      "Thanks for choosing Tsunami Development. We've successfully received your project request and our team will review the details before following up with the next steps.",
    button: "View project request",
    statusLabel: "Request received",
    statusColor: "#64748b",
  },
  approved: {
    subject: "Your project has been approved!",
    title: "Good news — your project is approved.",
    message:
      "We've reviewed your request and are ready to move forward. Your project has been approved and is now ready for team assignment.",
    button: "View your project",
    statusLabel: "Approved",
    statusColor: "#16865d",
  },
  team_assigned: {
    subject: "Your project team has been selected",
    title: "Your team is ready.",
    message:
      "We've selected the team who will help bring your project to life. You can follow the next steps and future updates through your client portal.",
    button: "View your project",
    statusLabel: "Team assigned",
    statusColor: "#2563eb",
  },
  in_progress: {
    subject: "Work has started on your project",
    title: "Things are underway.",
    message:
      "Our team has started working on your project. We'll keep you updated as things progress, and you can check the latest information anytime through your client portal.",
    button: "View project progress",
    statusLabel: "In progress",
    statusColor: "#2563eb",
  },
  review: {
    subject: "Your project materials are ready to review",
    title: "Your materials are ready.",
    message:
      "We've prepared your project materials and they're now available in your client portal. Take a look and approve the work or let us know if you'd like any changes.",
    button: "Review materials",
    statusLabel: "Ready for review",
    statusColor: "#b7791f",
  },
  payment: {
    subject: "Payment is ready for your project",
    title: "Your project is ready for payment.",
    message:
      "We've prepared your project invoice. You can review the details and complete your payment securely through your client portal.",
    button: "View invoice",
    statusLabel: "Payment requested",
    statusColor: "#2563eb",
  },
  finished: {
    subject: "Your project is complete",
    title: "We've made it to the finish line.",
    message:
      "Your project delivery is complete! Thank you for trusting Tsunami Development with your project. We appreciate the opportunity to work with you.",
    button: "View completed project",
    statusLabel: "Completed",
    statusColor: "#16865d",
  },
}

const isStage = (value: string | null | undefined): value is Stage =>
  value === "request_created" ||
  value === "approved" ||
  value === "team_assigned" ||
  value === "in_progress" ||
  value === "review" ||
  value === "payment" ||
  value === "finished"

const escapeHtml = (value: string) =>
  value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;")

const formatDate = (value: string | null) => {
  if (!value) return ""

  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "long",
  }).format(new Date(`${value}T00:00:00`))
}

const portalUrl = (siteUrl: string, path: string) =>
  new URL(path, siteUrl).toString()

function emailHtml({
  customerName,
  projectName,
  content,
  portalLink,
  dueDate,
  message,
}: {
  customerName: string
  projectName: string
  content: (typeof stageContent)[Stage]
  portalLink: string
  dueDate: string | null
  message?: string
}) {
  const greeting = customerName
    ? `Hi ${escapeHtml(customerName)},`
    : "Hello,"

  const safeProjectName = escapeHtml(projectName)
  const safeButton = escapeHtml(content.button)
  const safeTitle = escapeHtml(content.title)
  const safeMessage = escapeHtml(message ?? content.message)
  const safePortalLink = escapeHtml(portalLink)
  const safeStatus = escapeHtml(content.statusLabel)

  return `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="color-scheme" content="light" />
  <meta name="supported-color-schemes" content="light" />
  <title>${safeTitle}</title>
</head>

<body style="margin:0;padding:0;background-color:#f3f6fb;font-family:Arial,Helvetica,sans-serif;color:#172b4d;">

  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#f3f6fb;">
    <tr>
      <td align="center" style="padding:40px 16px;">

        <!-- Main email container -->
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:600px;background-color:#ffffff;border:1px solid #e5eaf2;border-radius:16px;overflow:hidden;">

          <!-- Brand header -->
          <tr>
            <td style="padding:27px 36px;background-color:#102b50;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                <tr>
                  <td align="left" valign="middle">
                    <p style="margin:0;color:#ffffff;font-size:19px;font-weight:700;letter-spacing:-0.4px;">
                      TSUNAMI<span style="color:#65a9ff;">.</span>
                    </p>
                    <p style="margin:5px 0 0;color:#a9bdd7;font-size:10px;font-weight:600;letter-spacing:2px;">
                      DEVELOPMENT
                    </p>
                  </td>
                  <td align="right" valign="middle">
                    <span style="display:inline-block;padding:7px 11px;border:1px solid #345477;border-radius:20px;color:#c7d8ed;font-size:10px;font-weight:600;letter-spacing:1px;">
                      PROJECT UPDATE
                    </span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Blue accent -->
          <tr>
            <td height="4" style="height:4px;background-color:#3987e8;font-size:0;line-height:0;">
              &nbsp;
            </td>
          </tr>

          <!-- Main content -->
          <tr>
            <td style="padding:42px 36px 36px;">

              <p style="margin:0 0 22px;color:#64748b;font-size:15px;line-height:1.5;">
                ${greeting}
              </p>

              <!-- Status -->
              <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin-bottom:20px;">
                <tr>
                  <td style="padding:7px 12px;background-color:#f1f5f9;border-radius:6px;">
                    <table role="presentation" cellspacing="0" cellpadding="0" border="0">
                      <tr>
                        <td style="padding-right:7px;">
                          <span style="display:inline-block;width:7px;height:7px;border-radius:50%;background-color:${content.statusColor};"></span>
                        </td>
                        <td style="color:${content.statusColor};font-size:11px;font-weight:700;letter-spacing:0.7px;text-transform:uppercase;">
                          ${safeStatus}
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>

              <h1 style="margin:0;color:#102b50;font-size:29px;font-weight:700;line-height:1.25;letter-spacing:-0.8px;">
                ${safeTitle}
              </h1>

              <p style="margin:15px 0 0;color:#52657d;font-size:15px;line-height:1.8;">
                ${safeMessage}
              </p>

              <!-- Project details -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin-top:30px;background-color:#f7f9fc;border:1px solid #e8edf4;border-radius:10px;">
                <tr>
                  <td style="padding:20px 22px;">
                    <p style="margin:0 0 8px;color:#8492a6;font-size:10px;font-weight:700;letter-spacing:1.4px;text-transform:uppercase;">
                      PROJECT
                    </p>
                    <p style="margin:0;color:#183455;font-size:16px;font-weight:700;line-height:1.5;">
                      ${safeProjectName}
                    </p>

                    ${
                      dueDate
                        ? `
                    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                      <tr>
                        <td style="padding-top:15px;border-top:1px solid #e5eaf2;">
                          <p style="margin:12px 0 5px;color:#8492a6;font-size:10px;font-weight:700;letter-spacing:1.2px;text-transform:uppercase;">
                            TARGET COMPLETION
                          </p>
                          <p style="margin:0;color:#334e6f;font-size:14px;font-weight:600;">
                            ${escapeHtml(formatDate(dueDate))}
                          </p>
                        </td>
                      </tr>
                    </table>
                    `
                        : ""
                    }
                  </td>
                </tr>
              </table>

              <!-- Call to action -->
              <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin-top:30px;">
                <tr>
                  <td align="center" bgcolor="#1769c2" style="border-radius:8px;">
                    <a
                      href="${safePortalLink}"
                      target="_blank"
                      style="display:inline-block;padding:15px 24px;color:#ffffff;font-size:14px;font-weight:700;text-decoration:none;border-radius:8px;"
                    >
                      ${safeButton} &nbsp; →
                    </a>
                  </td>
                </tr>
              </table>

              <p style="margin:22px 0 0;color:#8492a6;font-size:12px;line-height:1.7;">
                You can sign in to your client portal at any time to view your project details and keep up with the latest updates.
              </p>

            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="padding:25px 36px;background-color:#f8fafc;border-top:1px solid #e8edf4;">

              <p style="margin:0 0 8px;color:#183455;font-size:13px;font-weight:700;">
                Tsunami Development
              </p>

              <p style="margin:0;color:#8492a6;font-size:12px;line-height:1.7;">
                Message your team from your portal or reach out to us at
                <a href="mailto:contact@tsunamidev.org" style="color:#1769c2;text-decoration:none;">
                  contact@tsunamidev.org
                </a>.
              </p>

              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin-top:20px;">
                <tr>
                  <td style="padding-top:15px;border-top:1px solid #e5eaf2;">
                    <p style="margin:0;color:#a0acbb;font-size:10px;line-height:1.6;">
                      © ${new Date().getFullYear()} Tsunami Development. All rights reserved.
                    </p>
                  </td>
                </tr>
              </table>

            </td>
          </tr>

        </table>

        <!-- Outside footer -->
        <p style="margin:20px 0 0;color:#a0acbb;font-size:11px;line-height:1.6;text-align:center;">
          This email was sent regarding a project in your Tsunami Development client portal.
        </p>

      </td>
    </tr>
  </table>

</body>
</html>
`
}

export async function notifyProjectStageTransition({
  projectId,
  previousStage,
  nextStage,
  siteUrl,
  dateChange,
  workflowReason,
}: {
  projectId: string
  previousStage: string | null | undefined
  nextStage: string | null | undefined
  siteUrl: string
  dateChange?: { previousDate: string | null; nextDate: string | null }
  workflowReason?: string
}) {
  if (previousStage === nextStage || !isStage(nextStage)) {
    console.info("Project stage notification skipped", {
      projectId,
      previousStage: previousStage ?? null,
      nextStage: nextStage ?? null,
      reason: previousStage === nextStage ? "same_stage" : "unsupported_stage",
    })

    return { status: "skipped" as const }
  }

  console.info("Project stage transition detected", {
    projectId,
    previousStage: previousStage ?? null,
    nextStage,
  })

  const admin = createAdminServiceClient()

  const { data: project, error: projectError } = await admin
    .from("projects")
    .select("id,user_id,name,due_date")
    .eq("id", projectId)
    .maybeSingle()

  if (projectError || !project) {
    throw new Error("Unable to load the project for notification")
  }

  const [{ data: profile }, { data: invoice }] = await Promise.all([
    admin
      .from("profiles")
      .select("email,display_name")
      .eq("id", project.user_id)
      .maybeSingle(),

    admin
      .from("invoices")
      .select("id")
      .eq("project_id", projectId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ])

  const recipient = profile?.email?.trim().toLowerCase() ?? null
  const content = stageContent[nextStage]

  const approvalDateMessage =
    nextStage === "approved" && dateChange
      ? dateChange.previousDate === dateChange.nextDate
        ? dateChange.nextDate
          ? `Your project has been approved and its target date remains ${formatDate(dateChange.nextDate)}. It is ready for assignment.`
          : "Your project has been approved and no target date has been set yet. It is ready for assignment."
        : dateChange.nextDate
          ? dateChange.previousDate
            ? `Your project has been approved and its target date has changed from ${formatDate(dateChange.previousDate)} to ${formatDate(dateChange.nextDate)}.`
            : `Your project has been approved and a target date of ${formatDate(dateChange.nextDate)} has been set.`
          : "Your project has been approved and its target date has been removed."
      : undefined

  const manualStatusMessage = workflowReason?.trim()
    ? `${approvalDateMessage ?? content.message} This update reflects a change to the project plan. Current progress: ${content.title}. ${workflowReason.trim()}`
    : approvalDateMessage

  const link =
    nextStage === "payment" && invoice?.id
      ? portalUrl(siteUrl, `/portal/invoices/${invoice.id}`)
      : portalUrl(siteUrl, `/portal/projects/${projectId}`)

  const { error: insertError } = await admin
    .from("project_stage_notifications")
    .insert({
      project_id: projectId,
      stage: nextStage,
      recipient_email: recipient,
    })

  if (insertError && insertError.code !== "23505") {
    console.error("Unable to insert project stage notification log", {
      projectId,
      stage: nextStage,
      code: insertError.code,
      message: insertError.message,
    })

    throw insertError
  }

  if (insertError?.code === "23505") {
    console.info("Project stage notification log already exists", {
      projectId,
      stage: nextStage,
    })
  }

  const { data: existing, error: existingError } = await admin
    .from("project_stage_notifications")
    .select("id,status,attempt_count")
    .eq("project_id", projectId)
    .eq("stage", nextStage)
    .maybeSingle()

  if (existingError) {
    console.error("Unable to read project stage notification log", {
      projectId,
      stage: nextStage,
      code: existingError.code,
      message: existingError.message,
    })

    throw existingError
  }

  if (!existing || existing.status === "sent" || existing.status === "processing") {
    return { status: existing?.status ?? "skipped" as const }
  }

  console.info("Project stage notification attempt created", {
    projectId,
    stage: nextStage,
    notificationId: existing.id,
    hasRecipient: Boolean(recipient),
  })

  const { data: claimed } = await admin
    .from("project_stage_notifications")
    .update({
      status: "processing",
      attempt_count: existing.attempt_count + 1,
      updated_at: new Date().toISOString(),
      last_error: null,
    })
    .eq("id", existing.id)
    .in("status", ["pending", "failed"])
    .select("id")
    .maybeSingle()

  if (!claimed) {
    return { status: "skipped" as const }
  }

  if (!recipient) {
    await admin
      .from("project_stage_notifications")
      .update({
        status: "failed",
        last_error: "The customer has no email address.",
        updated_at: new Date().toISOString(),
      })
      .eq("id", existing.id)

    return { status: "failed" as const }
  }

  try {
    const user = process.env.ZOHOMAIL_USER
    const pass = process.env.ZOHOMAIL_PASS

    if (!user || !pass) {
      throw new Error("Email delivery is not configured")
    }

    const transporter = nodemailer.createTransport({
      host: process.env.ZOHOMAIL_SMTP_HOST ?? "smtp.zoho.com",
      port: Number(process.env.ZOHOMAIL_SMTP_PORT ?? 465),
      secure: true,
      auth: {
        user,
        pass,
      },
    })

    await transporter.sendMail({
      from:
        process.env.PROJECT_NOTIFICATION_FROM ??
        "Tsunami Development <no-reply@tsunamidev.org>",
      to: recipient,
      subject: content.subject,
      html: emailHtml({
        customerName: profile?.display_name ?? "",
        projectName: project.name,
        content,
        portalLink: link,
        dueDate: project.due_date,
        message: manualStatusMessage,
      }),
    })

    await admin
      .from("project_stage_notifications")
      .update({
        status: "sent",
        sent_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", existing.id)

    return { status: "sent" as const }
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message.slice(0, 500)
        : "Email delivery failed"

    await admin
      .from("project_stage_notifications")
      .update({
        status: "failed",
        last_error: message,
        updated_at: new Date().toISOString(),
      })
      .eq("id", existing.id)

    console.error("Project stage notification failed:", {
      projectId,
      stage: nextStage,
      recipient: Boolean(recipient),
      message,
    })

    return { status: "failed" as const }
  }
}
