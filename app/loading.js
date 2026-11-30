import { PageSkeleton } from "../components/Skeleton";

// يظهر فورًا أثناء الانتقال بين الصفحات بدل شاشة فارغة
export default function Loading() {
  return (
    <main className="max-w-6xl mx-auto px-4 pb-28 pt-6">
      <PageSkeleton hero />
    </main>
  );
}
