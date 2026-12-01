"use client";

import { ErrorVista } from "@/components/ui/error-vista";

export default function ErrorSitio(props: { error: Error & { digest?: string }; reset: () => void }) {
  return <main className="not-found-shell"><ErrorVista {...props} inicio="/" titulo="h1" /></main>;
}
