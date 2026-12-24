import Link from "next/link"
import { Code, Mail, Palette, Phone } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"

export default function ContactPage() {
  return (
    <div className="flex min-h-screen flex-col">
      <section className="bg-gradient-to-br from-slate-900 to-blue-900 py-16 text-white lg:py-24">
        <div className="container mx-auto px-4 text-center">
          <h1 className="text-4xl font-bold md:text-5xl">Start Your Web Project</h1>
          <p className="mx-auto mt-6 max-w-3xl text-xl leading-relaxed text-slate-200">
            Create your client account to get started and keep your project updates in one place.
          </p>
        </div>
      </section>

      <section className="flex-1 py-16">
        <div className="container mx-auto grid max-w-5xl gap-8 px-4 lg:grid-cols-[1.1fr_0.9fr]">
          <Card className="flex flex-col justify-center rounded-3xl border-0 bg-gradient-to-br from-white to-slate-50 shadow-lg">
            <CardHeader>
              <CardTitle className="text-3xl">Create your project space</CardTitle>
              <CardDescription className="mt-2 text-base leading-relaxed">
                Sign up for a client account to begin a new project. Once your account is confirmed, your project will appear in your portal with a planning status so you can follow its progress.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button asChild className="w-full rounded-full bg-gradient-to-r from-blue-500 to-cyan-500 py-6 text-base shadow-lg transition hover:from-blue-600 hover:to-cyan-600 hover:shadow-xl">
                <Link href="/signup">Create a client account</Link>
              </Button>
              <p className="mt-4 text-center text-sm text-slate-500">
                Already have an account? <Link href="/login" className="font-semibold text-primary hover:underline">Sign in</Link>
              </p>
            </CardContent>
          </Card>

          <Card className="rounded-3xl border-0 bg-gradient-to-br from-white to-slate-50 shadow-lg">
            <CardHeader>
              <CardTitle className="text-2xl">Get in touch</CardTitle>
              <CardDescription>Have a question before creating your account?</CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="flex items-start gap-4"><Mail className="mt-1 size-6 text-blue-600" /><div><h3 className="font-semibold">Email</h3><p className="mt-1 text-slate-600">contact@tsunamidev.org</p><p className="mt-1 text-sm text-slate-500">General project questions</p></div></div>
              <div className="flex items-start gap-4"><Phone className="mt-1 size-6 text-blue-600" /><div><h3 className="font-semibold">Phone</h3><p className="mt-1 text-slate-600">Unavailable</p></div></div>
              <div className="border-t pt-6"><p className="mb-4 text-sm font-semibold text-slate-700">Service-specific inquiries</p><div className="space-y-4"><div className="flex items-center gap-3"><Palette className="size-5 text-blue-600" /><div><p className="font-semibold">Web Design</p><p className="text-sm text-slate-600">design@tsunamidev.org</p></div></div><div className="flex items-center gap-3"><Code className="size-5 text-green-600" /><div><p className="font-semibold">Development</p><p className="text-sm text-slate-600">dev@tsunamidev.org</p></div></div></div></div>
            </CardContent>
          </Card>
        </div>
      </section>
    </div>
  )
}
