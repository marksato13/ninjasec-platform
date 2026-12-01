"use client";

import { ErrorVista } from "@/components/ui/error-vista";

export default function ErrorPanel(props: { error: Error & { digest?: string }; reset: () => void }) {
  return <ErrorVista {...props} inicio="/dashboard" />;
}
