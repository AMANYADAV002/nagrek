import Link from "next/link";

/** Coral aperture mark and word, drawn with spans. No image file. */
export function NagrekBrand({ href = "/" }: { href?: string }) {
  return (
    <Link id="brand-home-link" href={href} className="nagrek-brand" aria-label="Nagrek home">
      <span className="nagrek-brand-mark" aria-hidden>
        <span className="nagrek-brand-blade blade-1" />
        <span className="nagrek-brand-blade blade-2" />
        <span className="nagrek-brand-blade blade-3" />
        <span className="nagrek-brand-blade blade-4" />
        <span className="nagrek-brand-blade blade-5" />
        <span className="nagrek-brand-blade blade-6" />
      </span>
      <span className="nagrek-brand-word">
        nagrek<span className="nagrek-brand-dot">.</span>
      </span>
    </Link>
  );
}
