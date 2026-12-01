import { ApiError } from "@/lib/session-expired";
import s from "./ordenes.module.css";

export function isWorkOrdersForbidden(error: unknown) {
  return error instanceof ApiError && error.status === 403;
}

export function retryWorkOrders(failureCount: number, error: unknown) {
  return !isWorkOrdersForbidden(error) && failureCount < 1;
}

export function LoadError({ message, retry, pending }: { message: string; retry: () => void; pending: boolean }) {
  return (
    <div className={s.relatedHeading}>
      <p role="alert" className={s.relatedError}>{message}</p>
      <button type="button" className={`button button-secondary ${s.target}`} onClick={retry} disabled={pending}>Reintentar</button>
    </div>
  );
}
