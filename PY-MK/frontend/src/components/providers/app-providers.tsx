"use client";

import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

import { SESSION_CHANGED, USER_KEY } from "@/lib/auth";

type AppProvidersProps = {
  children: ReactNode;
};

export function AppProviders({ children }: AppProvidersProps) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 60_000,
            refetchOnWindowFocus: false,
          },
        },
      }),
  );

  // Lo que cargó una persona no se le muestra a la siguiente. Se vacía al entrar y no al salir:
  // al salir, la pantalla aún montada volvería a pedirlo sin sesión.
  useEffect(() => {
    const clear = () => queryClient.clear();
    // Pudo entrar en otra pestaña.
    const fromOtherTab = (event: StorageEvent) => {
      if (event.key === USER_KEY && event.newValue && event.newValue !== event.oldValue) clear();
    };
    window.addEventListener(SESSION_CHANGED, clear);
    window.addEventListener("storage", fromOtherTab);
    return () => {
      window.removeEventListener(SESSION_CHANGED, clear);
      window.removeEventListener("storage", fromOtherTab);
    };
  }, [queryClient]);

  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}
