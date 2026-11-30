export function AmbientBackground() {
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      <div className="absolute -top-40 -right-32 size-[42rem] rounded-full bg-[radial-gradient(ellipse,rgba(143,41,72,0.28),transparent_65%)] blur-2xl" />
      <div className="absolute bottom-0 left-[-10%] size-[36rem] rounded-full bg-[radial-gradient(ellipse,rgba(110,169,156,0.16),transparent_65%)] blur-2xl" />
      <div className="absolute top-1/3 left-1/3 size-[28rem] rounded-full bg-[radial-gradient(ellipse,rgba(201,130,80,0.12),transparent_65%)] blur-2xl" />
      <div className="absolute inset-0 bg-[linear-gradient(rgb(255_255_255/0.025)_1px,transparent_1px),linear-gradient(90deg,rgb(255_255_255/0.025)_1px,transparent_1px)] bg-[size:72px_72px] [mask-image:radial-gradient(ellipse_at_center,black_30%,transparent_75%)]" />
    </div>
  );
}
