import { Skeleton } from "@/components/ui/skeleton";

/**
 * Esqueleto exibido na hora em que o usuário clica no menu: a troca de tela fica instantânea
 * enquanto os dados chegam do banco (e o Next pré-carrega este estado nos links visíveis).
 */
export default function AppLoading() {
  return (
    <div className="grid gap-4" aria-busy="true" aria-live="polite">
      <div className="grid gap-2">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>
      <Skeleton className="h-20 w-full rounded-xl" />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-24 rounded-xl" />
        ))}
      </div>
      <Skeleton className="h-72 w-full rounded-xl" />
    </div>
  );
}
