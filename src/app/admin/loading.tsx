import { Bone } from "@/components/skeleton";

/** Shown instantly when moving between admin pages, while the server prepares the page. */
export default function AdminLoading() {
  return (
    <div aria-busy="true" aria-label="Loading">
      <Bone className="h-3 w-28" />
      <Bone className="mt-3 h-8 w-64 max-w-full" />
      <Bone className="mt-2 h-4 w-80 max-w-full" />
      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => <Bone key={i} className="h-28" />)}
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-5">
        <Bone className="h-52 lg:col-span-3" />
        <Bone className="h-52 lg:col-span-2" />
      </div>
      <Bone className="mt-4 h-64" />
    </div>
  );
}
