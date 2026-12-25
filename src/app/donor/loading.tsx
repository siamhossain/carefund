import { Bone } from "@/components/skeleton";

/** Shown instantly when moving between donor screens, while the server prepares the page. */
export default function DonorLoading() {
  return (
    <div aria-busy="true" aria-label="Loading">
      <Bone className="h-3 w-28" />
      <Bone className="mt-3 h-8 w-48" />
      <Bone className="mt-4 h-56" />
      <div className="mt-4 grid grid-cols-3 gap-3">
        {[0, 1, 2].map((i) => <Bone key={i} className="h-28" />)}
      </div>
      <Bone className="mt-6 h-40" />
    </div>
  );
}
