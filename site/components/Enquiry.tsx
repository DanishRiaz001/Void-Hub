"use client";
/**
 * The buyer's enquiry list, kept in the browser (localStorage) so it survives
 * page loads. Also holds the drawers and the small "added" message.
 */
import Link from "next/link";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Icon } from "./Icon";
import type { LineId } from "@/lib/types";

export type Item = { slug: string; name: string; line: LineId };

type Ctx = {
  items: Item[];
  has: (slug: string) => boolean;
  toggle: (item: Item) => void;
  add: (item: Item) => void;
  remove: (slug: string) => void;
  clear: () => void;
  drawer: "bag" | "menu" | null;
  open: (d: "bag" | "menu") => void;
  close: () => void;
  toast: (t: string) => void;
};

const EnquiryContext = createContext<Ctx | null>(null);
const KEY = "void-enquiry-v1";
export const DRAFT_KEY = "void-quote-draft-v1";

export function useEnquiry() {
  const c = useContext(EnquiryContext);
  if (!c) throw new Error("useEnquiry outside EnquiryProvider");
  return c;
}

function readItems(): Item[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || "[]");
    return Array.isArray(v) ? v.filter((i) => i && typeof i.slug === "string" && typeof i.name === "string").slice(0, 40) : [];
  } catch {
    return [];
  }
}

export function EnquiryProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Item[]>([]);
  const [drawer, setDrawer] = useState<Ctx["drawer"]>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const loaded = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    setItems(readItems());
    loaded.current = true;
    const onStorage = (e: StorageEvent) => e.key === KEY && setItems(readItems());
    addEventListener("storage", onStorage);
    return () => removeEventListener("storage", onStorage);
  }, []);

  useEffect(() => {
    if (!loaded.current) return;
    try { localStorage.setItem(KEY, JSON.stringify(items)); } catch {}
  }, [items]);

  const toast = useCallback((t: string) => {
    setMsg(t);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setMsg(null), 2200);
  }, []);

  const value = useMemo<Ctx>(() => ({
    items,
    has: (slug) => items.some((i) => i.slug === slug),
    add: (item) => setItems((cur) => (cur.some((i) => i.slug === item.slug) ? cur : [...cur, item])),
    toggle: (item) => {
      const on = items.some((i) => i.slug === item.slug);
      setItems((cur) => (on ? cur.filter((i) => i.slug !== item.slug) : [...cur, item]));
      if (!on) toast("Added to your enquiry list");
    },
    remove: (slug) => setItems((cur) => cur.filter((i) => i.slug !== slug)),
    clear: () => setItems([]),
    drawer,
    open: setDrawer,
    close: () => setDrawer(null),
    toast,
  }), [items, drawer, toast]);

  return (
    <EnquiryContext.Provider value={value}>
      {children}
      <div className={"toast" + (msg ? " show" : "")} role="status" aria-live="polite">
        {msg && <><Icon name="check" />{msg}</>}
      </div>
    </EnquiryContext.Provider>
  );
}

export function AddButton({ item, big = false }: { item: Item; big?: boolean }) {
  const { has, toggle } = useEnquiry();
  const on = has(item.slug);
  return (
    <button type="button" className={`btn ${big ? "b1" : "sm b2"} add`} aria-pressed={on} onClick={() => toggle(item)}>
      <Icon name={on ? "check" : "plus"} />
      {on ? (big ? "In your enquiry list" : "In your list") : big ? "Add to enquiry list" : "Add to enquiry"}
    </button>
  );
}

/** "Request a sample" from a product page: adds the style and sets the form to samples. */
export function SampleLink({ item, className = "btn b2" }: { item: Item; className?: string }) {
  const { add } = useEnquiry();
  return (
    <Link
      className={className}
      href="/samples"
      onClick={() => {
        add(item);
        try {
          const d = JSON.parse(localStorage.getItem(DRAFT_KEY) || "{}") || {};
          const lines: string[] = Array.isArray(d.lines) ? d.lines : [];
          localStorage.setItem(DRAFT_KEY, JSON.stringify({
            ...d, need: "Samples first", step: 0,
            lines: lines.includes(item.line) ? lines : [...lines, item.line],
          }));
        } catch {}
      }}
    >
      Request a sample
    </Link>
  );
}
