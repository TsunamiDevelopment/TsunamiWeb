"use client"

import { ArrowRight, Menu } from "lucide-react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { useState } from "react"

import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet"

const navigation = [
	{ name: "Home", href: "/" },
	{ name: "Our Work", href: "/projects" },
	{ name: "About", href: "/about" },
	{ name: "Contact", href: "/contact" },
	{ name: "Client Portal", href: "/login" },
]

export default function Navbar() {
	const pathname = usePathname()
	const [isOpen, setIsOpen] = useState(false)

	return (
		<header className="sticky top-0 z-50 w-full border-b border-slate-200/80 bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/80">
			<div className="container mx-auto px-4 sm:px-6">
				<div className="flex min-h-16 items-center justify-between gap-4">
					<Link href="/" className="flex min-w-0 items-center gap-2.5" aria-label="Tsunami Development home">
						<div className="size-10 shrink-0 overflow-hidden rounded-xl shadow-md shadow-blue-950/10">
							<img
								src="/assets/img/Tsunami.png"
								alt="Tsunami Logo"
								className="h-full w-full object-cover"
							/>
						</div>
						<span className="truncate text-base font-bold tracking-tight text-slate-950 sm:text-xl">Tsunami Development</span>
					</Link>

					{/* Desktop Navigation */}
					<nav className="hidden items-center gap-6 lg:flex xl:gap-8" aria-label="Main navigation">
						{navigation.map((item) => (
							<Link
								key={item.name}
								href={item.href}
								className={`py-5 text-sm font-medium transition-colors hover:text-blue-600 ${
									pathname === item.href ? "text-blue-600" : "text-slate-600"
								}`}
							>
								{item.name}
							</Link>
						))}
						<Button asChild size="sm" className="ml-1 bg-blue-700 text-white shadow-sm hover:bg-blue-800">
							<Link href="/contact">Start a project <ArrowRight className="size-4" aria-hidden="true" /></Link>
						</Button>
					</nav>

					{/* Mobile Navigation */}
					<Sheet open={isOpen} onOpenChange={setIsOpen}>
						<SheetTrigger asChild>
							<Button
								variant="ghost"
								size="icon"
								className="rounded-full hover:bg-slate-100 lg:hidden"
								aria-label="Open navigation menu"
							>
								<Menu className="h-5 w-5" />
								<span className="sr-only">Toggle menu</span>
							</Button>
						</SheetTrigger>
						<SheetContent side="right" className="w-[min(88vw,400px)] rounded-l-3xl border-slate-200 bg-white p-6">
							<SheetHeader className="border-b border-slate-100 pb-6 pr-8 text-left">
								<SheetTitle className="flex items-center gap-2 text-slate-950">
									<img src="/assets/img/Tsunami.png" alt="" className="size-8 rounded-lg" />
									Tsunami Development
								</SheetTitle>
								<SheetDescription>Explore the site or tell us about your next project.</SheetDescription>
							</SheetHeader>
							<nav className="mt-8 flex flex-col gap-2" aria-label="Mobile navigation">
								{navigation.map((item) => (
									<Link
										key={item.name}
										href={item.href}
										onClick={() => setIsOpen(false)}
										className={`rounded-xl px-3 py-3 text-lg font-medium transition-colors hover:bg-blue-50 hover:text-blue-700 ${
											pathname === item.href ? "text-blue-600" : "text-slate-600"
										}`}
									>
										{item.name}
									</Link>
								))}
							</nav>
							<Button asChild size="lg" className="mt-8 w-full bg-blue-700 text-white hover:bg-blue-800">
								<Link href="/contact" onClick={() => setIsOpen(false)}>Start a project <ArrowRight className="size-4" aria-hidden="true" /></Link>
							</Button>
						</SheetContent>
					</Sheet>
				</div>
			</div>
		</header>
	)
}
