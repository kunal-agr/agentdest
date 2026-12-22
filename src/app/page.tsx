export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-[1120px] flex-col justify-center px-4 py-12 sm:px-8">
      <div className="max-w-lg space-y-3">
        <p className="text-xs font-semibold tracking-[0.06em] text-muted uppercase">Phase 0</p>
        <h1 className="font-display text-3xl font-bold tracking-tight text-ink">AgentDest</h1>
        <p className="text-sm text-muted">
          Foundation is running. Classic task CRUD arrives in Phase 1, and Agent mode follows in
          subsequent phases.
        </p>
      </div>
    </main>
  );
}
