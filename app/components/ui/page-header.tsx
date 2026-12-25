import type { ReactNode } from "react";

type PageHeaderProps = { title: string; above?: string; description?: string; actions?: ReactNode };

export function PageHeader({ title, above, description, actions }: PageHeaderProps) {
  return (
    <header className="mb-2.5 flex flex-wrap items-end justify-between gap-4 md:mb-0">
      <div className="min-w-0 wrap-anywhere">
        {above && <p className="mb-1 font-medium text-quiet">{above}</p>}
        <h1 className="text-title-phone font-bold md:text-title">{title}</h1>
        {description && <p className="mt-1.5 max-w-[62ch] text-quiet">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-3">{actions}</div>}
    </header>
  );
}
