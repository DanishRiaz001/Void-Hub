import Image from "next/image";
import type { ReactNode } from "react";
import { ButtonLink } from "@/components/ui/button";
import { certificateMissing } from "@/lib/products/details";
import type { Product } from "@/lib/products/records";
import { notSet, showLevel, showPieces, showSample } from "@/lib/products/show";
import { ShowButton } from "./show-button";

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-3 border-t border-line py-2.25">
      <dt className="text-quiet">{label}</dt>
      <dd className="text-right font-bold">{children}</dd>
    </div>
  );
}

const unset = <span className="font-medium text-quiet">{notSet}</span>;

export function ProductCard({ product, photo }: { product: Product; photo?: string }) {
  const blocked = certificateMissing(product);
  const levels = product.price_tiers.map((level) => showLevel(level, product.currency));
  return (
    <article className="flex w-full min-w-0 flex-col overflow-hidden rounded-panel-phone bg-white wrap-anywhere md:rounded-panel">
      <div className="relative flex aspect-16/10 w-full items-center justify-center bg-status-lost p-4 text-center font-semibold text-quiet">
        {photo ? (
          <Image src={photo} alt={`Photo of ${product.name}`} fill unoptimized className="object-cover" />
        ) : product.photo_paths.length > 0 ? (
          "The photo did not load"
        ) : (
          "No photo yet"
        )}
      </div>
      <div className="flex flex-1 flex-col px-5.5 pt-5 pb-5.5">
        <h2 className="text-heading font-bold">{product.name}</h2>
        <p className="mt-1 mb-3.5 line-clamp-3 flex-1 text-quiet">{product.description || "No description yet"}</p>
        {blocked && (
          <p className="mb-3.5 rounded-button bg-act-soft px-4 py-3 font-semibold">
            Cannot be offered yet. Add its certificate first.
          </p>
        )}
        <dl>
          <Row label="Minimum order">{product.minimum_order === null ? unset : showPieces(product.minimum_order)}</Row>
          <Row label="Price each">
            {levels.length === 0
              ? unset
              : levels.map(({ from, price }) => (
                  <span key={from} className="block">
                    <span className="font-medium text-quiet">{from}</span> {price}
                  </span>
                ))}
          </Row>
          <Row label="Sample">{product.sample_price === null ? unset : showSample(product.sample_price, product.currency)}</Row>
          <Row label="Certificate">{product.certificate_path ? "Added" : blocked ? "Add the file" : "Not needed"}</Row>
        </dl>
        <div className="mt-3.5 flex flex-col gap-3">
          <ButtonLink href={`/products/${product.id}`} look="outline">
            Edit product<span className="sr-only">: {product.name}</span>
          </ButtonLink>
          {!product.is_active && <ShowButton id={product.id} shown={false} name={product.name} />}
        </div>
      </div>
    </article>
  );
}
