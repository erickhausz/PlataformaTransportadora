"use client";

import { ThemeProvider as NextThemesProvider } from "next-themes";

// O script anti-flash do next-themes só precisa rodar no HTML vindo do servidor. No cliente o
// React 19 avisa sobre <script> renderizado por componente; com um type não executável o aviso
// some e o comportamento é o mesmo (a tag já usa suppressHydrationWarning).
const scriptProps = typeof window === "undefined" ? undefined : ({ type: "application/json" } as const);

export function ThemeProvider(props: React.ComponentProps<typeof NextThemesProvider>) {
  return <NextThemesProvider scriptProps={scriptProps} {...props} />;
}
