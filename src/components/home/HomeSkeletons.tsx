export function ProductRailSkeleton() {
  return (
    <section className="bg-blush-100 py-5 md:py-8">
      <div className="mx-auto max-w-[1280px]">
        <div className="flex items-end justify-between px-4 pb-3 md:px-10 md:pb-4">
          <div className="h-8 w-40 rounded bg-blush-200" />
          <div className="h-4 w-20 rounded bg-blush-200" />
        </div>
        <div className="flex gap-3 overflow-hidden px-4 md:px-10">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="w-[164px] shrink-0 md:w-[230px]">
              <div className="aspect-[3/4] animate-pulse rounded-xl bg-blush-200" />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export function CategoryIconSkeleton() {
  return (
    <section className="bg-white py-5 md:py-8">
      <div className="mx-auto flex max-w-[1200px] justify-between gap-3 px-4 md:px-10">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="flex flex-col items-center gap-2">
            <div className="h-[54px] w-[54px] animate-pulse rounded-full bg-blush-200 md:h-[88px] md:w-[88px]" />
            <div className="h-3 w-14 rounded bg-blush-200" />
          </div>
        ))}
      </div>
    </section>
  );
}

export function EssentialsSkeleton() {
  return (
    <section className="bg-white py-10 md:py-14">
      <div className="mx-auto max-w-[1100px] px-4 md:px-10">
        <div className="mx-auto mb-6 h-9 w-56 rounded bg-blush-200" />
        <div className="grid gap-4 md:grid-cols-[333px_1fr] md:items-center md:gap-8 lg:gap-14">
          <div className="aspect-[4/5] animate-pulse rounded-xl bg-blush-100 md:aspect-auto md:h-[592px]" />
          <div>
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="py-2.5 md:py-3">
                <div className="h-[60px] animate-pulse rounded-[10px] bg-blush-100 md:h-[68px]" />
              </div>
            ))}
            {/* The Babe Trio card's place, so the section doesn't grow when it loads. */}
            <div className="mt-4 h-[416px] animate-pulse rounded-2xl bg-blush-100 md:mt-5 md:h-[435px] lg:h-[321px]" />
          </div>
        </div>
      </div>
    </section>
  );
}

export function InstagramSkeleton() {
  return (
    <section className="bg-white py-10 md:py-14">
      <div className="mx-auto max-w-[1200px] px-4 md:px-10">
        <div className="mx-auto mb-6 h-9 w-64 rounded bg-blush-200" />
        <div className="grid grid-cols-2 gap-1.5 md:grid-cols-4 md:gap-2.5">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="aspect-square animate-pulse rounded-md bg-blush-100" />
          ))}
        </div>
      </div>
    </section>
  );
}
