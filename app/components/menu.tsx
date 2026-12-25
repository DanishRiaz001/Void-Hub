"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const pages = {
  today: { href: "/", label: "Today", icon: "M4 11l8-7 8 7v9h-5v-6H9v6H4z" },
  find: { href: "/find-buyers", label: "Find buyers", icon: "M11 4.5a6.5 6.5 0 100 13 6.5 6.5 0 000-13M16 16l4.5 4.5" },
  scout: { href: "/scout", label: "Scout", icon: "M12 3v3M12 18v3M3 12h3M18 12h3M12 7a5 5 0 100 10 5 5 0 000-10M12 11.5v1" },
  leads: {
    href: "/leads",
    label: "Leads",
    icon: "M9 4.5a3.5 3.5 0 100 7 3.5 3.5 0 000-7M3 20c0-3.5 2.5-6 6-6s6 2.5 6 6M16 5a3.5 3.5 0 010 6.5M18 14.5c2 .8 3 2.8 3 5.5",
  },
  messages: { href: "/messages", label: "Messages", icon: "M4 5h16v11H9l-5 4z" },
  products: { href: "/products", label: "Products", icon: "M8 4l-5 3 2 5 2-1v9h10v-9l2 1 2-5-5-3c-1 2-2.5 3-4 3S9 6 8 4z" },
  orders: { href: "/orders", label: "Orders", icon: "M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8" },
  settings: {
    href: "/settings",
    label: "Settings",
    icon: "M4 7h9M19 7h1M16 4.5a2.5 2.5 0 100 5 2.5 2.5 0 000-5M4 17h1M11 17h9M8 14.5a2.5 2.5 0 100 5 2.5 2.5 0 000-5",
  },
};

const sideLinks = [pages.today, pages.find, pages.scout, pages.leads, pages.messages, pages.products, pages.orders, pages.settings];
const phoneTopLinks = [pages.scout, pages.products, pages.settings];
const phoneBarLinks = [pages.today, { ...pages.find, label: "Find" }, pages.leads, pages.messages, pages.orders];

function Icon({ path }: { path: string }) {
  return (
    <svg
      aria-hidden="true"
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="shrink-0"
    >
      <path d={path} />
    </svg>
  );
}

function useCurrent() {
  const path = usePathname();
  return (href: string) => (path === href || (href !== "/" && path.startsWith(`${href}/`)) ? "page" : undefined);
}

export function SideMenu() {
  const current = useCurrent();
  return (
    <div className="hidden w-56 shrink-0 bg-menu md:block">
      <nav aria-label="Main" className="sticky top-0 flex h-dvh flex-col gap-1.5 overflow-y-auto px-4 py-6">
        <p className="px-3 pt-1 pb-5 text-logo font-bold tracking-[-0.01em] text-white">VOID HUB</p>
        {sideLinks.map(({ href, label, icon }) => (
          <Link
            key={href}
            href={href}
            aria-current={current(href)}
            className="flex min-h-11.5 shrink-0 items-center gap-3 rounded-menu px-3 font-medium text-menu-text last:mt-auto not-aria-[current=page]:hover:bg-menu-hover aria-[current=page]:bg-white aria-[current=page]:font-semibold aria-[current=page]:text-menu"
          >
            <Icon path={icon} />
            {label}
          </Link>
        ))}
      </nav>
    </div>
  );
}

export function PhoneTop() {
  const current = useCurrent();
  return (
    <div className="flex items-center justify-between gap-2 py-1.5 pr-2 pl-5 md:hidden">
      <p className="text-heading-phone font-bold tracking-[-0.01em]">VOID HUB</p>
      <nav aria-label="More pages" className="flex">
        {phoneTopLinks.map(({ href, label }) => (
          <Link
            key={href}
            href={href}
            aria-current={current(href)}
            className="flex min-h-11 items-center rounded-menu px-3 text-note font-semibold text-quiet aria-[current=page]:bg-menu aria-[current=page]:text-white"
          >
            {label}
          </Link>
        ))}
      </nav>
    </div>
  );
}

export function PhoneBar() {
  const current = useCurrent();
  return (
    <nav
      aria-label="Main"
      className="sticky bottom-0 z-10 flex bg-menu px-1.5 pt-1.5 pb-[max(1.25rem,env(safe-area-inset-bottom))] md:hidden"
    >
      {phoneBarLinks.map(({ href, label, icon }) => (
        <Link
          key={href}
          href={href}
          aria-current={current(href)}
          className="flex min-h-15 min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-menu text-tab font-semibold text-menu-quiet aria-[current=page]:text-white"
        >
          <Icon path={icon} />
          {label}
        </Link>
      ))}
    </nav>
  );
}
