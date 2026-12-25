/** Grey placeholder blocks shown while a page loads (loading.tsx). Purely visual. */
export function Bone({ className = "" }: { className?: string }) {
  return <div className={`animate-pulse rounded-xl bg-ink/[0.07] motion-reduce:animate-none ${className}`} />;
}
