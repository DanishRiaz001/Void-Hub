"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore, useTransition, type ChangeEvent, type FormEvent } from "react";
import { Button, ButtonLink } from "@/components/ui/button";
import { Checkbox, Input, Select, Textarea } from "@/components/ui/fields";
import { Panel } from "@/components/ui/panel";
import {
  alwaysNeedsCertificate,
  categories,
  currencies,
  maxLevels,
  parseProduct,
  type FieldErrors,
  type ProductForm,
} from "@/lib/products/details";
import { checkFile, fileRules, maxPhotos, type FileKind } from "@/lib/products/files";
import { prepareUploads, saveProduct } from "./actions";

type NewFile = { file: File; type: string };
type Photo = { key: string; url?: string; path?: string; added?: NewFile };
type Certificate = { path?: string; added?: NewFile };

export type SavedProduct = ProductForm & {
  id: string;
  photos: { path: string; url?: string }[];
  certificate: string | null;
};

const notSaved = "Your product was not saved. Check your internet and try again. What you typed is still here.";
const nothing = () => () => {};
const useReady = () => useSyncExternalStore(nothing, () => true, () => false);

const extraFields = new Set([
  "description", "fabric", "sizes", "currency", "samplePrice", "minimumOrder", "leadTimeDays", "photos", "certificate",
]);
const hasExtra = (name: string) => extraFields.has(name) || name.startsWith("levels");

/** True when the product already has anything beyond its name and category, so editing shows it all at once. */
function alreadyFilledIn(saved?: SavedProduct): boolean {
  if (!saved) return false;
  return Boolean(
    saved.description || saved.fabric || saved.sizes.length > 0 || saved.samplePrice || saved.minimumOrder || saved.leadTimeDays ||
      saved.levels.some((level) => level.quantity || level.price) || saved.photos.length > 0 || saved.certificate,
  );
}

function readForm(form: HTMLFormElement): ProductForm {
  const data = new FormData(form);
  const text = (name: string) => String(data.get(name) ?? "");
  const prices = data.getAll("levelPrice").map(String);
  return {
    name: text("name"),
    category: text("category"),
    description: text("description"),
    fabric: text("fabric"),
    sizes: text("sizes"),
    minimumOrder: text("minimumOrder"),
    samplePrice: text("samplePrice"),
    currency: text("currency"),
    leadTimeDays: text("leadTimeDays"),
    certificateNeeded: data.has("certificateNeeded"),
    levels: data.getAll("levelQuantity").map((quantity, index) => ({ quantity: String(quantity), price: prices[index] })),
  };
}

function FilePicker({ label, kind, multiple, onPick }: { label: string; kind: FileKind; multiple?: boolean; onPick: (files: File[]) => void }) {
  const pick = (event: ChangeEvent<HTMLInputElement>) => {
    const files = [...(event.target.files ?? [])];
    event.target.value = "";
    if (files.length > 0) onPick(files);
  };
  return (
    <label className="inline-flex min-h-12 cursor-pointer items-center justify-center rounded-button border-[1.5px] border-outline bg-white px-5.5 py-2 text-center font-semibold hover:bg-page has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-act">
      {label}
      <input type="file" className="sr-only" accept={fileRules[kind].types.join(",")} multiple={multiple} onChange={pick} />
    </label>
  );
}

const Problem = ({ children }: { children?: string }) => (
  <p role="alert" className={children ? "mt-3 font-semibold text-danger" : ""}>{children}</p>
);

export function ProductEditor({ saved }: { saved?: SavedProduct }) {
  const router = useRouter();
  const ready = useReady();
  const [pending, startSaving] = useTransition();
  const [productId] = useState(() => saved?.id ?? crypto.randomUUID());
  const [category, setCategory] = useState(saved?.category ?? "");
  const [showMore, setShowMore] = useState(() => alreadyFilledIn(saved));
  const [needed, setNeeded] = useState(saved?.certificateNeeded ?? false);
  const [levels, setLevels] = useState(() =>
    (saved?.levels.length ? saved.levels : [{ quantity: "", price: "" }]).map((level, key) => ({ ...level, key })),
  );
  const nextLevel = useRef(levels.length);
  const [photos, setPhotos] = useState<Photo[]>(() => saved?.photos.map((photo) => ({ ...photo, key: photo.path })) ?? []);
  const [certificate, setCertificate] = useState<Certificate | null>(saved?.certificate ? { path: saved.certificate } : null);
  const [errors, setErrors] = useState<FieldErrors>({});
  const uploaded = useRef(new Map<File, string>());
  const formRef = useRef<HTMLFormElement>(null);
  const previews = useRef(new Set<string>());

  useEffect(() => {
    const addresses = previews.current;
    return () => addresses.forEach((address) => URL.revokeObjectURL(address));
  }, []);
  useEffect(() => {
    formRef.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus();
  }, [errors]);

  const alwaysNeeded = alwaysNeedsCertificate(category);
  const errorInHidden = Object.keys(errors).some((name) => errors[name] && hasExtra(name));
  const open = showMore || alwaysNeeded || errorInHidden;
  const setError = (name: string, message: string) => setErrors((now) => ({ ...now, [name]: message }));

  async function addPhotos(files: File[]) {
    const problems: string[] = [];
    const added: Photo[] = [];
    for (const file of files) {
      const checked = await checkFile("photo", file);
      if ("problem" in checked) {
        problems.push(`${file.name} ${checked.problem}`);
        continue;
      }
      if (photos.length + added.length >= maxPhotos) {
        problems.push(`You can add up to ${maxPhotos} photos.`);
        break;
      }
      const url = URL.createObjectURL(file);
      previews.current.add(url);
      added.push({ key: url, url, added: { file, type: checked.type } });
    }
    setPhotos((now) => [...now, ...added].slice(0, maxPhotos));
    setError("photos", problems.join(" "));
  }

  async function addCertificate([file]: File[]) {
    const checked = await checkFile("certificate", file);
    if ("problem" in checked) return setError("certificate", `${file.name} ${checked.problem}`);
    setCertificate({ added: { file, type: checked.type } });
    setError("certificate", "");
  }

  function removeLevel(key: number) {
    setLevels((now) => now.filter((level) => level.key !== key));
    setErrors((now) => Object.fromEntries(Object.entries(now).filter(([name]) => !name.startsWith("levels"))));
  }

  async function upload(): Promise<string | null> {
    const waiting = [
      ...photos.map(({ added }) => ({ kind: "photo" as const, added })),
      { kind: "certificate" as const, added: certificate?.added },
    ].flatMap(({ kind, added }) => (added && !uploaded.current.has(added.file) ? [{ kind, ...added }] : []));
    if (waiting.length === 0) return null;
    const prepared = await prepareUploads({
      productId,
      files: waiting.map(({ kind, file, type }) => ({ kind, type, size: file.size })),
    });
    if (!prepared.ok) return prepared.message;
    for (const [index, { path, url }] of prepared.uploads.entries()) {
      const { file, type } = waiting[index];
      const answer = await fetch(url, { method: "PUT", body: file, headers: { "Content-Type": type } });
      if (!answer.ok) return `${file.name} did not upload. Try again. What you typed is still here.`;
      uploaded.current.set(file, path);
    }
    return null;
  }

  async function save(form: ProductForm) {
    try {
      const problem = await upload();
      if (problem) return setErrors({ form: problem });
      const pathOf = (item: { path?: string; added?: NewFile }) => item.path ?? uploaded.current.get(item.added!.file)!;
      const result = await saveProduct({
        productId,
        isNew: !saved,
        form,
        photos: photos.map(pathOf),
        certificate: certificate && pathOf(certificate),
      });
      if (result.ok) return router.push("/products");
      for (const [file, path] of uploaded.current) if (result.refused?.includes(path)) uploaded.current.delete(file);
      setErrors(result.errors);
    } catch {
      setErrors({ form: notSaved });
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = readForm(event.currentTarget);
    const parsed = parseProduct(form);
    if (!parsed.ok) return setErrors(parsed.errors);
    setErrors({});
    startSaving(() => save(form));
  }

  const fieldProblem = Object.keys(errors).some((name) => name !== "form" && errors[name]);

  return (
    <form ref={formRef} onSubmit={submit} noValidate className="flex flex-col gap-3.5 md:gap-6">
      <Panel title="About the product">
        <div className="grid gap-5 lg:grid-cols-2">
          <Input label="Product name" name="name" defaultValue={saved?.name} error={errors.name} />
          <Select
            label="Category"
            name="category"
            defaultValue={saved?.category ?? ""}
            onChange={(event) => setCategory(event.target.value)}
            error={errors.category}
          >
            <option value="" disabled>Pick one</option>
            {Object.entries(categories).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </Select>
          <div hidden={!open} className={open ? "contents" : undefined}>
            <div className="lg:col-span-2">
              <Textarea
                label="Description"
                name="description"
                hint="What it is and what you can add, like a label, print or embroidery."
                defaultValue={saved?.description}
                error={errors.description}
              />
            </div>
            <Input label="Fabric" name="fabric" hint="Like: cotton fleece, 400 gsm" defaultValue={saved?.fabric} error={errors.fabric} />
            <Input label="Sizes" name="sizes" hint="Put a comma between sizes, like: S, M, L, XL" defaultValue={saved?.sizes} error={errors.sizes} />
          </div>
        </div>
        {!open && (
          <Button look="outline" className="mt-5" onClick={() => setShowMore(true)}>
            Add price, photos and more details
          </Button>
        )}
      </Panel>

      <div hidden={!open} className="flex flex-col gap-3.5 md:gap-6">
          <Panel title="Price and order">
            <div className="grid gap-5 md:grid-cols-2">
              <Select label="Currency" name="currency" defaultValue={saved?.currency ?? "USD"} error={errors.currency}>
                {currencies.map((currency) => <option key={currency}>{currency}</option>)}
              </Select>
              <Input label="Sample price" name="samplePrice" inputMode="decimal" autoComplete="off" hint="Write 0 if samples are free." defaultValue={saved?.samplePrice} error={errors.samplePrice} />
              <Input label="Minimum order" name="minimumOrder" inputMode="numeric" autoComplete="off" hint="Number of pieces" defaultValue={saved?.minimumOrder} error={errors.minimumOrder} />
              <Input label="Days to make" name="leadTimeDays" inputMode="numeric" autoComplete="off" hint="From payment to ready" defaultValue={saved?.leadTimeDays} error={errors.leadTimeDays} />
            </div>
            <h3 className="mt-7 font-bold">Price by quantity</h3>
            <p className="mt-1 mb-4 text-quiet">Bigger orders often cost less for each piece. Add a price for each quantity.</p>
            <div className="space-y-4">
              {levels.map((level, index) => (
                <div
                  key={level.key}
                  role="group"
                  aria-label={`Price level ${index + 1}`}
                  className="grid grid-cols-2 items-start gap-3 border-b border-line pb-4 sm:grid-cols-[1fr_1fr_auto]"
                >
                  <Input label="Pieces, from" name="levelQuantity" inputMode="numeric" autoComplete="off" defaultValue={level.quantity} error={errors[`levels.${index}.quantity`]} />
                  <Input label="Price each" name="levelPrice" inputMode="decimal" autoComplete="off" defaultValue={level.price} error={errors[`levels.${index}.price`]} />
                  <Button look="outline" className="col-span-2 sm:col-span-1 sm:mt-8" onClick={() => removeLevel(level.key)}>
                    Remove<span className="sr-only"> price level {index + 1}</span>
                  </Button>
                </div>
              ))}
            </div>
            <Problem>{errors.levels}</Problem>
            {levels.length < maxLevels && (
              <Button
                look="outline"
                className="mt-4"
                onClick={() => setLevels((now) => [...now, { key: nextLevel.current++, quantity: "", price: "" }])}
              >
                Add a price level
              </Button>
            )}
          </Panel>

          <Panel title="Photos">
            <p className="mb-4 text-quiet">JPG, PNG or WebP, up to 10 MB each. The first photo shows on the product card.</p>
            {photos.length > 0 && (
              <ul className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                {photos.map((photo, index) => (
                  <li key={photo.key}>
                    <div className="relative flex aspect-16/10 items-center justify-center overflow-hidden rounded-button bg-status-lost p-2 text-center text-label font-semibold text-quiet">
                      {photo.url ? <Image src={photo.url} alt={`Photo ${index + 1}`} fill unoptimized className="object-cover" /> : "Did not load"}
                    </div>
                    <Button look="outline" className="mt-2 w-full" disabled={pending} onClick={() => setPhotos((now) => now.filter(({ key }) => key !== photo.key))}>
                      Remove<span className="sr-only"> photo {index + 1}</span>
                    </Button>
                  </li>
                ))}
              </ul>
            )}
            {photos.length < maxPhotos && <FilePicker label="Add photos" kind="photo" multiple onPick={addPhotos} />}
            <Problem>{errors.photos}</Problem>
          </Panel>

          <Panel title="Certificate">
        {alwaysNeeded ? (
          <p className="mb-4 font-semibold">{categories[category as keyof typeof categories]} products always need a certificate.</p>
        ) : (
          <Checkbox
            label="This product needs a certificate"
            name="certificateNeeded"
            defaultChecked={needed}
            onChange={(event) => setNeeded(event.target.checked)}
          />
        )}
        {(alwaysNeeded || needed) && !certificate && (
          <p className="my-4 rounded-button bg-act-soft px-4 py-3 font-semibold">
            You can save this product now, but it cannot be offered until you add the certificate file.
          </p>
        )}
        {certificate && (
          <div className="my-4 flex flex-wrap items-center gap-3">
            {certificate.added ? (
              <p className="font-semibold">{certificate.added.file.name}</p>
            ) : (
              <a href={`/products/${productId}/certificate`} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center font-semibold text-brand hover:text-brand-dark">
                Open the certificate
              </a>
            )}
            <Button look="outline" disabled={pending} onClick={() => setCertificate(null)}>
              Remove<span className="sr-only"> the certificate</span>
            </Button>
          </div>
        )}
        {(alwaysNeeded || needed || certificate) && (
          <>
            <FilePicker label={certificate ? "Pick another file" : "Add the certificate"} kind="certificate" onPick={addCertificate} />
            <p className="mt-2 text-note text-quiet">PDF, JPG or PNG, up to 20 MB.</p>
          </>
        )}
        <Problem>{errors.certificate}</Problem>
          </Panel>
      </div>

      <div>
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={!ready || pending}>{pending ? "Saving" : "Save product"}</Button>
          <ButtonLink href="/products" look="outline">Cancel</ButtonLink>
        </div>
        <Problem>{errors.form || (fieldProblem ? "Fix the parts marked in red, then save again." : "")}</Problem>
      </div>
    </form>
  );
}
