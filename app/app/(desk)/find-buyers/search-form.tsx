"use client";

import Link from "next/link";
import { useActionState, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { certificateNeed, longestTyped } from "@/lib/find-buyers/typed-product";
import { Checkbox, Input, Select } from "@/components/ui/fields";
import { startSearch } from "./actions";

type Choice = { value: string; label: string; disabled?: boolean };
type Rule = "allowed" | "check" | "blocked";
type Props = {
  who: string[];
  where: (Choice & { inText: string; rule: Rule })[];
  sizes: Choice[];
  offers: Choice[];
  /** The medical specialties, in order, the first one meaning "no specialty chosen". */
  specialties: Choice[];
  /** Kinds of product, such as medical, that have a product with its certificate. */
  certified: string[];
  chosen: { who: string; where: string; size: string; offer: string; typed: string; specialty: string; repeat: boolean };
};

function Picker({ title, name, choices, value, pick, note }: {
  title: string; name: string; choices: Choice[]; value: string; pick: (value: string) => void; note?: ReactNode;
}) {
  return (
    <div className="min-w-0">
      <Select label={title} name={name} value={value} onChange={(event) => pick(event.target.value)}>
        {choices.map((choice) => (
          <option key={choice.value} value={choice.value} disabled={choice.disabled}>{choice.label}</option>
        ))}
      </Select>
      {note && <div className="mt-3 text-note text-quiet">{note}</div>}
    </div>
  );
}

export function SearchForm({ who, where, sizes, offers, specialties, certified, chosen }: Props) {
  const [state, search, pending] = useActionState(startSearch, {});
  const [buyer, setBuyer] = useState(chosen.who);
  const [country, setCountry] = useState(chosen.where);
  const [size, setSize] = useState(chosen.size);
  const [offer, setOffer] = useState(chosen.offer);
  const [typed, setTyped] = useState(chosen.typed);
  const [specialty, setSpecialty] = useState(chosen.specialty);
  const [repeat, setRepeat] = useState(chosen.repeat);
  const place = where.find(({ value }) => value === country);
  const need = certificateNeed(typed);
  const isTyped = typed.trim() !== "";
  const locked = offers.some(({ disabled }) => disabled);
  const isMedical = buyer === "Medical suppliers";

  const pickBuyer = (value: string) => {
    setBuyer(value);
    if (value !== "Medical suppliers") setSpecialty(specialties[0].value);
  };

  return (
    <form action={search} aria-label="Search for buyers">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Picker title="Who buys from you?" name="who" choices={who.map((value) => ({ value, label: value }))} value={buyer} pick={pickBuyer} />
        {isMedical && (
          <Picker title="Which specialty?" name="specialty" choices={specialties} value={specialty} pick={setSpecialty} />
        )}
        <Picker
          title="Where are they?"
          name="where"
          choices={where}
          value={country}
          pick={setCountry}
          note={
            place?.rule === "blocked" ? (
              <p className="rounded-button bg-act-soft px-4 py-3 text-ink">
                <strong>Email is blocked in {place.inText}.</strong> You can find and save companies there, but the app never writes to them.
              </p>
            ) : place?.rule === "check" ? (
              <p>You must confirm permission for each contact in {place.inText} before the app can email them.</p>
            ) : null
          }
        />
        <Picker title="How big is their business?" name="size" choices={sizes} value={size} pick={setSize} />
        <Picker
          title={isTyped ? "Which of your products is closest?" : "What will you offer?"}
          name="offer"
          choices={isTyped ? [...offers, { value: "", label: "None of these" }] : offers}
          value={offer}
          pick={setOffer}
          note={
            locked && (
              <p>
                A product that needs a certificate cannot be offered yet.{" "}
                <Link href="/products" className="font-semibold text-brand underline">Add the certificate in Products</Link>
              </p>
            )
          }
        />
      </div>
      <div className="mt-4.5 max-w-sm">
        <Input
          label="Type any product name"
          name="typed"
          value={typed}
          maxLength={longestTyped}
          placeholder="For example: velour tracksuit"
          autoComplete="off"
          onChange={(event) => setTyped(event.target.value)}
          hint="The app looks for businesses that could buy it, not for product pages. Leave it empty to search with one of your products below."
        />
        {need && !certified.includes(need.category) && (
          <p role="status" className="mt-3 rounded-button bg-act-soft px-4 py-3 text-note text-ink">
            <strong>{need.note}</strong> You can look for buyers now. The app writes no offer to them until this product and its certificate are in Products.
          </p>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3 pt-4.5">
        <Button type="submit" disabled={pending} className="max-md:w-full">{pending ? "Starting" : "Search now"}</Button>
        <Checkbox
          name="repeat"
          label="Repeat this search every morning"
          checked={repeat}
          onChange={(event) => setRepeat(event.target.checked)}
        />
      </div>
      {state.error && <p role="alert" className="mt-3 font-semibold text-danger">{state.error}</p>}
    </form>
  );
}
