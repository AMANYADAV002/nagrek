/** Shared dining light for every route except the opaque landing canvas. */
export function AmbientBackground() {
  return (
    <div aria-hidden className="nagrek-stage pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      <div className="nagrek-stage-light nagrek-stage-merlot" />
      <div className="nagrek-stage-light nagrek-stage-teal" />
      <div className="nagrek-stage-light nagrek-stage-copper" />
      <div className="nagrek-stage-ring left-[-4rem] top-32 size-56" />
      <div className="nagrek-stage-ring top-[58%] right-[-2rem] size-28 rotate-45" />
      <svg className="nagrek-stage-glass nagrek-stage-glass-left" viewBox="0 0 120 150" fill="none">
        <path d="M34 14H86L82 47C80 65 72 78 60 85C48 78 40 65 38 47L34 14Z" />
        <path d="M60 85V124M42 127H78" />
      </svg>
      <svg className="nagrek-stage-glass nagrek-stage-glass-right" viewBox="0 0 150 130" fill="none">
        <path d="M26 43H105V82C105 99 93 111 76 111H55C38 111 26 99 26 82V43Z" />
        <path d="M105 54H117C133 54 133 89 117 89H105" />
        <path d="M17 119C42 126 89 126 116 119" />
      </svg>
    </div>
  );
}
