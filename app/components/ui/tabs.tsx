import Link from "next/link";

type FilterChipProps = { href: string; label: string; selected: boolean };

export function FilterChip({ href, label, selected }: FilterChipProps) {
  return (
    <Link
      href={href}
      aria-current={selected ? "true" : undefined}
      className={`inline-flex min-h-11 items-center rounded-full px-4.5 font-semibold ${
        selected ? "bg-brand text-white" : "bg-chip text-ink hover:bg-chip-hover"
      }`}
    >
      {label}
    </Link>
  );
}

export function Tabs({ label, items }: { label: string; items: FilterChipProps[] }) {
  return (
    <nav aria-label={label} className="flex flex-wrap gap-2.5">
      {items.map((item) => (
        <FilterChip key={item.href} {...item} />
      ))}
    </nav>
  );
}
