import { Mail, MapPin, Phone } from "lucide-react"
import Link from "next/link"

export default function Footer() {
  return (
    <footer className="bg-slate-900 text-white">
      <div className="container mx-auto px-4 py-12 sm:px-6 sm:py-16">
        <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-4 lg:gap-8">
          {/* Company Info */}
          <div className="sm:col-span-2">
            <div className="flex items-center space-x-2 mb-4">
              <div className="h-10 w-10 rounded-xl flex items-center justify-center shadow-lg overflow-hidden">
							<img
								src="/assets/img/Tsunami.png"
								alt="Tsunami Logo"
								className="h-full w-full object-cover"
							/>
						</div>
              <span className="font-bold text-xl">Tsunami Development</span>
            </div>
            <p className="text-slate-300 mb-6 max-w-md">
              Websites, hosting, and practical support for people building something worth sharing.
            </p>
            <div className="space-y-2 text-sm">
              {/*<div className="flex items-center space-x-2">
                <MapPin className="h-4 w-4" />
                <span>N/A</span>
              </div>*/}
              {/*<div className="flex items-center space-x-2">
                <Phone className="h-4 w-4" />
                <span>+1 (123) 456-7890</span>
              </div>*/}
              <div className="flex items-center space-x-2">
                <Mail className="h-4 w-4" />
                <span>contact@tsunamidev.org</span>
              </div>
            </div>
          </div>

          {/* Quick Links */}
          <div>
            <h3 className="font-semibold text-lg mb-4">Quick Links</h3>
            <ul className="space-y-2 text-slate-300">
              <li>
                <Link href="/about" className="hover:text-white transition-colors">
                  About Us
                </Link>
              </li>
              <li>
                <Link href="/projects" className="hover:text-white transition-colors">
                  Our Work
                </Link>
              </li>
              <li>
                <Link href="/contact" className="hover:text-white transition-colors">
                  Contact
                </Link>
              </li>
            </ul>
          </div>

        </div>

        <div className="mt-12 border-t border-slate-700 pt-8">
          <div className="flex flex-col items-start gap-2 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-slate-400">© 2021–{new Date().getFullYear()} Tsunami Development. All rights reserved.</p>
            <p className="text-sm text-slate-400">Building the future, one project at a time.</p>
          </div>
        </div>
      </div>
    </footer>
  )
}
