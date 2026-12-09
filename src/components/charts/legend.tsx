/** Legenda HTML compacta acima do gráfico: identidade nunca só pela cor (texto + marcador). */
export function ChartLegend({ items }: { items: { label: string; color: string; shape?: "square" | "line" }[] }) {
  return (
    <ul className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
      {items.map((i) => (
        <li key={i.label} className="flex items-center gap-1.5">
          {i.shape === "line" ? (
            <span className="h-0.5 w-4 rounded-full" style={{ background: i.color }} />
          ) : (
            <span className="size-2.5 rounded-sm" style={{ background: i.color }} />
          )}
          {i.label}
        </li>
      ))}
    </ul>
  );
}
