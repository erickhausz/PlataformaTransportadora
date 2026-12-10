import { Skeleton } from "@/components/ui/skeleton";

/** Troca de aba instantânea no app do motorista enquanto os dados carregam. */
export default function DriverLoading() {
  return (
    <div className="grid gap-3" aria-busy="true">
      <Skeleton className="h-32 w-full rounded-xl" />
      <Skeleton className="h-16 w-full rounded-2xl" />
      <Skeleton className="h-16 w-full rounded-2xl" />
      <Skeleton className="h-16 w-full rounded-2xl" />
    </div>
  );
}
