import { LoginForm } from "@/components/portal/login-form"

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ notice?: string; reason?: string }> }) {
  const { notice, reason } = await searchParams
  return <LoginForm notice={notice} reason={reason} />
}
