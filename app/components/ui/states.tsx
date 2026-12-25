import type { ReactNode } from "react";

export function Loading() {
  return (
    <div role="status" className="rounded-panel-phone bg-white p-4.5 md:rounded-panel md:px-7 md:py-6.5">
      <p className="font-semibold text-quiet">Loading</p>
      <div aria-hidden="true" className="mt-4 space-y-3 motion-safe:animate-pulse">
        <div className="h-5 w-3/5 rounded-menu bg-chip" />
        <div className="h-5 rounded-menu bg-chip" />
        <div className="h-5 w-4/5 rounded-menu bg-chip" />
      </div>
    </div>
  );
}

type MessageProps = { title: string; children: ReactNode; action: ReactNode };

export function EmptyState({ title, children, action }: MessageProps) {
  return (
    <section className="rounded-panel-phone bg-white p-4.5 md:rounded-panel md:px-7 md:py-6.5">
      <h2 className="text-heading-phone font-bold md:text-heading">{title}</h2>
      <p className="mt-1 mb-5 max-w-[62ch] text-quiet">{children}</p>
      {action}
    </section>
  );
}

export function ErrorState({ title, children, action }: MessageProps) {
  return (
    <section role="alert" className="rounded-panel-phone bg-white p-4.5 md:rounded-panel md:px-7 md:py-6.5">
      <h2 className="text-heading-phone font-bold text-danger md:text-heading">{title}</h2>
      <p className="mt-1 mb-5 max-w-[62ch]">{children}</p>
      <div className="flex flex-wrap gap-3">{action}</div>
    </section>
  );
}
