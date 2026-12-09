"use client";

import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Usa o diálogo nativo do navegador: "Salvar como PDF" gera o PDF com o CSS de impressão. */
export function PrintButton({ label }: { label: string }) {
  return (
    <Button variant="outline" onClick={() => window.print()}>
      <Printer /> {label}
    </Button>
  );
}
