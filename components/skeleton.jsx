// هياكل تحميل خفيفة (بدون JavaScript) تظهر فورًا بدل عبارة "جارِ التحميل"
export function Sk({ className = "" }) {
  return <div aria-hidden className={`skeleton ${className}`} />;
}

export function PageSkeleton({ hero = false, cards = 4 }) {
  return (
    <div role="status" aria-label="جارِ التحميل" className="space-y-4">
      {hero && (
        <div className="flex flex-col items-center gap-3 py-6">
          <Sk className="h-28 w-28 !rounded-full" />
          <Sk className="h-8 w-56" />
          <Sk className="h-3 w-36" />
        </div>
      )}
      <div className="flex gap-2 justify-center">
        {[0, 1, 2].map((i) => (
          <Sk key={i} className="h-10 w-24" />
        ))}
      </div>
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {Array.from({ length: cards }).map((_, i) => (
          <Sk key={i} className="h-44" />
        ))}
      </div>
    </div>
  );
}
