"use client";

import React, { Suspense, useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ThemeLocaleProvider } from "@/features/filters/theme-locale-context";
import { GlobalFilterProvider } from "@/features/filters/filter-context";

export function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 60_000,
            gcTime: 10 * 60_000,
            retry: 1,
            refetchOnWindowFocus: false,
          },
        },
      })
  );

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeLocaleProvider>
        <Suspense fallback={<div className="min-h-screen bg-canvas" />}>
          <GlobalFilterProvider>{children}</GlobalFilterProvider>
        </Suspense>
      </ThemeLocaleProvider>
    </QueryClientProvider>
  );
}
