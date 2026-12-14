import { Wordmark } from "@/components/brand/wordmark";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main id="main" className="flex min-h-dvh flex-col items-center justify-center gap-6 px-4 py-12">
      <p className="text-[11px] tracking-[0.34em] text-[#EFD19C] uppercase">A table for every story</p>
      <Wordmark className="text-3xl" />
      <div className="w-full max-w-md">{children}</div>
    </main>
  );
}
