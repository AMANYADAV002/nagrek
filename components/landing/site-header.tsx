import Link from "next/link";
import { NagrekBrand } from "@/components/brand/nagrek-brand";

export function SiteHeader() {
  return (
    <header className="flex items-center justify-between pt-8 pb-6">
      <NagrekBrand />
      <nav aria-label="Site" className="flex items-center gap-5 text-xs text-white/60">
        <a id="nav-how-link" href="#how-it-works" className="transition-colors hover:text-white">
          How it works
        </a>
        <Link href="/sign-in" className="transition-colors hover:text-white">
          Sign in
        </Link>
      </nav>
    </header>
  );
}
