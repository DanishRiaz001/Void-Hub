import type { ReactNode } from "react";

const tones = { plain: "bg-white", act: "bg-act-soft", done: "bg-brand-soft" };

type PanelProps = { title?: string; tone?: keyof typeof tones; children: ReactNode };

export function Panel({ title, tone = "plain", children }: PanelProps) {
  return (
    <section
      className={`min-w-0 rounded-panel-phone p-4.5 wrap-anywhere md:rounded-panel md:px-7 md:py-6.5 ${tones[tone]}`}
    >
      {title && <h2 className="mb-1.5 text-heading-phone font-bold md:mb-4 md:text-heading">{title}</h2>}
      {children}
    </section>
  );
}
