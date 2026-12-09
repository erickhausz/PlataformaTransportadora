import Image from "next/image";
import { cn } from "@/lib/utils";

/** Logo da CSL Deliveries: versão azul no tema claro e prata no escuro. */
export function BrandLogo({ className, priority }: { className?: string; priority?: boolean }) {
  return (
    <span className={cn("relative inline-block aspect-[500/319]", className)}>
      <Image src="/brand/csl-logo.png" alt="CSL Deliveries" fill sizes="200px" priority={priority} className="object-contain dark:hidden" />
      <Image src="/brand/csl-logo-silver.png" alt="CSL Deliveries" fill sizes="200px" priority={priority} className="hidden object-contain dark:block" />
    </span>
  );
}
