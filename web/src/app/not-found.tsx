import Link from "next/link";

export default function NotFound() {
  return (
    <div className="container-x flex max-w-2xl flex-col items-start gap-5 py-28">
      <p className="eyebrow">404 · Rest</p>
      <h1 className="display text-6xl md:text-7xl">This page skipped a beat.</h1>
      <p className="text-charcoal">The page you were looking for does not exist or has moved.</p>
      <div className="flex gap-3"><Link href="/" className="btn-primary">Back to home</Link><Link href="/artists" className="btn-secondary">Explore artists</Link></div>
    </div>
  );
}
