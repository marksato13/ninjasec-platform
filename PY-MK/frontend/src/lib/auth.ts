export const TOKEN_KEY = "ninjasec_token";
export const USER_KEY = "ninjasec_user";
/** Entró otra persona: lo que estaba cargado no le corresponde. */
export const SESSION_CHANGED = "ninjasec:session-changed";

// Canonical user type — used for both session storage and API responses (/auth/me)
export type AuthUser = {
  id: number;
  name?: string;
  full_name?: string;
  role: string;
  email: string;
  job_title?: string | null;
  /** Vacío: las iniciales. `gen:<n>`: uno de los dibujos. Otra cosa: la imagen subida. */
  avatar_url?: string | null;
  is_active?: boolean;
  organization_id?: number | null;
  redirect_to?: string;
  /** Entró con una contraseña temporal: solo puede cambiarla. */
  must_change_password?: boolean;
};

export function getStoredToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(TOKEN_KEY);
}

export function getStoredUser(): AuthUser | null {
  if (typeof window === "undefined") return null;
  const raw = localStorage.getItem(USER_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as AuthUser;
  } catch {
    return null;
  }
}

export function persistSession(token: string, user: AuthUser): void {
  if (typeof window === "undefined") return;
  const previous = getStoredUser();
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(USER_KEY, JSON.stringify(user));
  if (previous?.id !== user.id || previous?.role !== user.role) window.dispatchEvent(new Event(SESSION_CHANGED));
}

/** Tras cambiar la contraseña, el token anterior ya no vale. */
export function replaceToken(token: string): void {
  if (typeof window !== "undefined") localStorage.setItem(TOKEN_KEY, token);
}

export function clearSession(): void {
  if (typeof window === "undefined") return;
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
}

export function hasSession(): boolean {
  return Boolean(getStoredToken() && getStoredUser());
}

export function getTokenExpiry(token: string | null): number | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  try {
    const payload = JSON.parse(
      atob(parts[1].replace(/-/g, "+").replace(/_/g, "/"))
    );
    return typeof payload.exp === "number" ? payload.exp * 1000 : null;
  } catch {
    return null;
  }
}

export function isTokenExpired(token: string | null = getStoredToken()): boolean {
  const expiry = getTokenExpiry(token);
  if (expiry === null) return false;
  return Date.now() >= expiry;
}

export function isAdminRole(role: string): boolean {
  return role === "super_admin" || role === "admin";
}

export function isPortalRole(role: string): boolean {
  return role === "client" || role === "partner";
}

export function getSessionDisplayName(): string {
  const user = getStoredUser();
  return user?.name || user?.email || "Sesion activa";
}
