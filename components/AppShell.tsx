"use client";

export default function AppShell() {
  return (
    <main className="flex flex-1 flex-col gap-4 p-6">
      <header className="flex items-center justify-between rounded-lg border border-border bg-surface px-4 py-3">
        <h1 className="text-lg font-semibold">Rolling Product</h1>
        <span className="text-sm text-muted">OLA Global</span>
      </header>
      <section className="flex h-[50vh] items-center justify-center rounded-lg border border-border bg-surface text-muted">
        Timeline coming soon
      </section>
    </main>
  );
}
