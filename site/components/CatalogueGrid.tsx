"use client";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { NotListed, ProductCard } from "./Blocks";
import { Icon } from "./Icon";
import { lineName } from "@/lib/data";
import type { LineId, Product } from "@/lib/types";

export function CatalogueGrid({ products, line, chips }: { products: Product[]; line: LineId | null; chips: ReactNode }) {
  const [q, setQ] = useState("");
  useEffect(() => {
    const s = new URLSearchParams(location.search).get("q");
    if (s) setQ(s.slice(0, 80));
  }, []);
  const term = q.toLowerCase().trim();
  const list = useMemo(
    () => products.filter((p) => !term || [p.name, p.summary, lineName(p.line), ...p.specs.map((s) => s[1])].join(" ").toLowerCase().includes(term)),
    [products, term],
  );
  return (
    <>
      <div className="ctools">
      {chips}
      <label className="search">
        <span className="sr">Search the catalogue</span>
        <Icon name="search" />
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search styles, like fleece or socks" autoComplete="off" />
      </label>
      </div>
      <p className="small mute" aria-live="polite">
        {list.length} {list.length === 1 ? "style" : "styles"}{line ? ` in ${lineName(line)}` : ""}{term ? ` matching "${q.trim()}"` : ""}
      </p>
      <div className="grid" style={{ marginTop: 12 }}>
        {list.length ? (
          <>{list.map((p) => <ProductCard p={p} key={p.slug} />)}<NotListed /></>
        ) : (
          <div className="empty" style={{ gridColumn: "1/-1" }}>
            <h3>No styles match &ldquo;{q.trim()}&rdquo;</h3>
            <p className="mute">Try another word, or send us your own design.</p>
            <button type="button" className="btn b2 sm" onClick={() => setQ("")}>Clear the search</button>
          </div>
        )}
      </div>
    </>
  );
}
