"use client";

import { ErrorVista } from "@/components/ui/error-vista";

export default function ErrorPortal(props: { error: Error & { digest?: string }; reset: () => void }) {
  return <ErrorVista {...props} inicio="/portal" />;
}
