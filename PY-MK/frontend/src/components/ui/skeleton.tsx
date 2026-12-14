export function Skeleton({ label }: { label: string }) {
  return (
    <span role="status" className="skeleton">
      <span className="sr-only">{label}</span>
    </span>
  );
}
