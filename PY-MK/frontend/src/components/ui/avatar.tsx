"use client";

import { useState } from "react";
import { getInitials } from "@/lib/role-utils";

type AvatarProps = {
  name: string;
  photo?: string | null;
  size?: "xs" | "sm" | "md" | "lg" | "xl" | "xxl";
};

export function Avatar({ name, photo, size = "md" }: AvatarProps) {
  const [failed, setFailed] = useState<string>();
  return (
    <span className="avatar" data-size={size} title={name} aria-hidden="true">
      {photo && photo !== failed ? (
        // La foto puede venir de un dominio del cliente, fuera del optimizador de Next.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={photo} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(photo)} />
      ) : getInitials(name)}
    </span>
  );
}
