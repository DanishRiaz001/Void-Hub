"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { Art } from "./Art";
import { Icon } from "./Icon";
import { useEnquiry } from "./Enquiry";
import { lineName } from "@/lib/data";
import type { Drawing } from "@/lib/types";

export type Thumb = { drawing: Drawing; colour: string; photo: string | null };

const NAV = [
  { href: "/catalogue", label: "Catalogue" },
  { href: "/private-label", label: "Private label" },
  { href: "/factory", label: "Factory" },
  { href: "/contact", label: "Contact" },
];

function Logo({ onClick }: { onClick?: () => void }) {
  return (
    <Link className="logo" href="/" aria-label="VOID SUPPLY CO. home" onClick={onClick}>
      <b>VOID</b><span>SUPPLY CO.</span>
    </Link>
  );
}

export function Header() {
  const path = usePathname();
  const { items, open } = useEnquiry();
  const current = (href: string) =>
    path === href || path.startsWith(href + "/") || (href === "/catalogue" && path.startsWith("/products/"));
  return (
    <header className="top">
      <div className="in">
        <Logo />
        <nav className="nav" aria-label="Main">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} aria-current={current(n.href) ? "page" : undefined}>{n.label}</Link>
          ))}
        </nav>
        <button className="btn sm b2 bag" type="button" aria-label={`Enquiry list, ${items.length} ${items.length === 1 ? "style" : "styles"}`} onClick={() => open("bag")}>
          <Icon name="bag" /><span className="lbl">Enquiry list</span><span className="count">{items.length}</span>
        </button>
        <Link className="btn sm b1 cta" href="/samples">Samples &amp; quote</Link>
        <button className="iconbtn menu-btn" type="button" aria-label="Open menu" onClick={() => open("menu")}>
          <Icon name="menu" />
        </button>
      </div>
    </header>
  );
}

function useDrawerFocus(isOpen: boolean, ref: React.RefObject<HTMLElement | null>) {
  const last = useRef<Element | null>(null);
  useEffect(() => {
    if (isOpen) {
      last.current = document.activeElement;
      const t = setTimeout(() => ref.current?.querySelector<HTMLElement>("button,a")?.focus(), 50);
      return () => clearTimeout(t);
    }
    if (last.current instanceof HTMLElement) last.current.focus();
  }, [isOpen, ref]);
}

export function Drawers({ thumbs }: { thumbs: Record<string, Thumb> }) {
  const { drawer, close, items, remove } = useEnquiry();
  const bagRef = useRef<HTMLElement>(null);
  const menuRef = useRef<HTMLElement>(null);
  const path = usePathname();
  useDrawerFocus(drawer === "bag", bagRef);
  useDrawerFocus(drawer === "menu", menuRef);

  useEffect(() => {
    if (!drawer) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [drawer, close]);

  // Close drawers when the page changes.
  useEffect(() => { close(); }, [path]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      <div className={"scrim" + (drawer ? " open" : "")} onClick={close} />
      <aside ref={bagRef} className={"drawer" + (drawer === "bag" ? " open" : "")} aria-label="Enquiry list" aria-hidden={drawer !== "bag"} inert={drawer !== "bag"}>
        <div className="dh">
          <h2>Enquiry list</h2>
          <button className="iconbtn" type="button" aria-label="Close enquiry list" onClick={close}><Icon name="x" /></button>
        </div>
        <div className="db">
          {items.length ? items.map((i) => {
            const t = thumbs[i.slug];
            return (
              <div className="bitem" key={i.slug}>
                <div className="th">{t && <Art drawing={t.drawing} colour={t.colour} photo={t.photo} name={i.name} />}</div>
                <div><Link href={`/products/${i.slug}`} onClick={close}>{i.name}</Link><small>{lineName(i.line)}</small></div>
                <button type="button" className="iconbtn" aria-label={`Remove ${i.name}`} onClick={() => remove(i.slug)}><Icon name="x" /></button>
              </div>
            );
          }) : (
            <div className="empty"><h3>Your list is empty</h3><p className="mute">Add styles from the catalogue, then ask for one price for all of them.</p></div>
          )}
        </div>
        <div className="df">
          <Link className="btn b1" href="/samples" onClick={close}>Ask for a price for these</Link>
          <Link className="btn b2" href="/catalogue" onClick={close}>Keep browsing</Link>
        </div>
      </aside>
      <aside ref={menuRef} className={"drawer" + (drawer === "menu" ? " open" : "")} aria-label="Menu" aria-hidden={drawer !== "menu"} inert={drawer !== "menu"}>
        <div className="dh">
          <Logo onClick={close} />
          <button className="iconbtn" type="button" aria-label="Close menu" onClick={close}><Icon name="x" /></button>
        </div>
        <div className="db">
          <nav className="mnav" aria-label="Mobile">
            <Link href="/" onClick={close}>Home</Link>
            <Link href="/catalogue" onClick={close}>Catalogue</Link>
            <Link href="/private-label" onClick={close}>Private label</Link>
            <Link href="/samples" onClick={close}>Samples and quote</Link>
            <Link href="/factory" onClick={close}>Factory</Link>
            <Link href="/contact" onClick={close}>Contact</Link>
          </nav>
        </div>
        <div className="df"><Link className="btn b1" href="/samples" onClick={close}>Request a sample</Link></div>
      </aside>
      <div className="mbar">
        <Link className="btn b1" href="/samples">Request a sample</Link>
        <Link className="btn b2" href="/contact" aria-label="WhatsApp and contact"><Icon name="chat" /></Link>
      </div>
    </>
  );
}
