export function RouteProgress() {
  return (
    <span
      className="admin-route-progress pointer-events-none fixed inset-x-0 top-0 z-[80] h-0.5 overflow-hidden bg-neutral-200"
      aria-hidden="true"
    >
      <span className="block h-full w-1/3 rounded-full bg-green-600" />
    </span>
  );
}
