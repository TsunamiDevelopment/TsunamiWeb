import { NextResponse, type NextRequest } from "next/server"
import { createClient } from "@/lib/supabase/server"

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code")
  const nextPath = request.nextUrl.searchParams.get("next")
  const safePath = nextPath?.startsWith("/") && !nextPath.startsWith("//") ? nextPath : "/portal"

  if (code) {
    const supabase = await createClient()
    const { error } = await supabase.auth.exchangeCodeForSession(code)
    if (!error) {
      return NextResponse.redirect(new URL(safePath, request.url))
    }
  }

  return NextResponse.redirect(new URL("/login?notice=confirmation", request.url))
}
