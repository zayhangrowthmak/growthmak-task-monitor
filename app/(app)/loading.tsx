// Shown the moment a tab is clicked, while the server prepares the page.
export default function Loading() {
  return (
    <div aria-busy="true" aria-live="polite">
      <span className="sr-only">Loading…</span>
      <div className="skeleton h-7 w-64" />
      <div className="skeleton mt-2 h-3.5 w-80" />
      <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => <div key={i} className="skeleton h-32" />)}
      </div>
      <div className="skeleton mt-4 h-64" />
    </div>
  );
}
