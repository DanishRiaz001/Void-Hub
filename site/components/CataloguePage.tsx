import Link from "next/link";
import { CatalogueGrid } from "./CatalogueGrid";
import { getCatalogue } from "@/lib/catalogue";
import { LINES } from "@/lib/data";
import type { LineId } from "@/lib/types";

export async function CataloguePage({ line }: { line: LineId | null }) {
  const { products } = await getCatalogue();
  const shown = line ? products.filter((p) => p.line === line) : products;
  const info = line ? LINES.find((l) => l.id === line) : null;
  return (
    <section className="band" aria-labelledby="h-cat">
      <div className="in">
        <div className="head">
          <h1 id="h-cat">{info ? info.name : "Catalogue"}</h1>
          <p className="lead">{info ? `${info.seo} Each style can carry your label, colours and packaging.` : "Base styles we make every week. Each can carry your label, colours and packaging. Add styles to your enquiry list and ask for one price for all of them."}</p>
        </div>
        <CatalogueGrid products={shown} line={line} chips={
          <nav className="chips" aria-label="Filter by product line">
            <Link className="chip" href="/catalogue" aria-current={!line ? "page" : undefined}>All <small>{products.length}</small></Link>
            {LINES.map((l) => (
              <Link key={l.id} className="chip" href={`/catalogue/${l.id}`} aria-current={line === l.id ? "page" : undefined}>
                {l.name} <small>{products.filter((p) => p.line === l.id).length}</small>
              </Link>
            ))}
          </nav>
        } />
      </div>
    </section>
  );
}
