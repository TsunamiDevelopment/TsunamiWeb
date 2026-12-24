import { NextResponse, type NextRequest } from "next/server"
import type { EmailOtpType } from "@supabase/supabase-js"
import { createClient } from "@/lib/supabase/server"

const emailVerificationTypes = new Set<EmailOtpType>([
  "email",
  "signup",
  "magiclink",
  "recovery",
  "invite",
  "email_change",
  "email_change_current",
  "email_change_new",
])

function safeAuthDiagnostic(event: string, details: Record<string, string | boolean | null>) {
  console.warn(`[auth/callback] ${event}`, details)
}

function confirmationFailure(
  request: NextRequest,
  reason: "expired" | "invalid" | "missing" | "exchange_failed" = "invalid",
) {
  const failureUrl = new URL("/login", request.url)
  failureUrl.searchParams.set("notice", "confirmation")
  failureUrl.searchParams.set("reason", reason)
  return NextResponse.redirect(failureUrl)
}

function failureReason(
  error: { code?: string; message?: string } | null,
  fallback: "invalid" | "exchange_failed" = "invalid",
) {
  const value = `${error?.code ?? ""} ${error?.message ?? ""}`.toLowerCase()
  if (value.includes("expired") || value.includes("otp_expired")) return "expired" as const
  if (value.includes("missing") || value.includes("not found")) return "missing" as const
  return fallback
}

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code")
  const flowId = request.nextUrl.searchParams.get("sb_flow_id")
  const tokenHash = request.nextUrl.searchParams.get("token_hash")
  const verificationType = request.nextUrl.searchParams.get("type")
  const authError = request.nextUrl.searchParams.get("error")
  const nextPath = request.nextUrl.searchParams.get("next")
  const safeNextPath = nextPath?.startsWith("/") && !nextPath.startsWith("//")
    ? nextPath
    : null

  const hasTokenHash = Boolean(tokenHash)
  const hasCode = Boolean(code)
  const isInvite = verificationType === "invite"

  if (authError) {
    safeAuthDiagnostic("provider error", {
      hasCode,
      hasTokenHash,
      type: verificationType,
      errorCode: request.nextUrl.searchParams.get("error_code"),
    })
    return confirmationFailure(
      request,
      failureReason({
        code: request.nextUrl.searchParams.get("error_code") ?? undefined,
        message: authError,
      }),
    )
  }

  const supabase = await createClient()

  if (code) {
    safeAuthDiagnostic("exchanging authorization code", {
      hasCode: true,
      hasTokenHash,
      type: verificationType,
    })
    const { error } = await supabase.auth.exchangeCodeForSession(
      code,
      flowId ? { flowId } : undefined,
    )
    if (error) {
      safeAuthDiagnostic("authorization code exchange failed", {
        hasCode: true,
        type: verificationType,
        errorCode: error.code ?? null,
        errorMessage: error.message ?? null,
      })
      return confirmationFailure(request, failureReason(error, "exchange_failed"))
    }
  } else if (
    tokenHash &&
    verificationType &&
    emailVerificationTypes.has(verificationType as EmailOtpType)
  ) {
    safeAuthDiagnostic("verifying token hash", {
      hasCode,
      hasTokenHash: true,
      type: verificationType,
      isInvite,
    })
    const { error } = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type: verificationType as EmailOtpType,
    })
    if (error) {
      safeAuthDiagnostic("token hash verification failed", {
        hasTokenHash: true,
        type: verificationType,
        isInvite,
        errorCode: error.code ?? null,
        errorMessage: error.message ?? null,
      })
      return confirmationFailure(request, failureReason(error))
    }
  } else {
    safeAuthDiagnostic("missing authentication parameters", {
      hasCode,
      hasTokenHash,
      type: verificationType,
      hasNext: Boolean(nextPath),
    })
    return confirmationFailure(request, "missing")
  }

  const successUrl = new URL(safeNextPath ?? "/login", request.url)
  if (!safeNextPath) successUrl.searchParams.set("notice", "confirmed")
  return NextResponse.redirect(successUrl)
}
