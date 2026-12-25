"use client";

import Link from "next/link";
import { useActionState, type ReactNode } from "react";
import { Button, ButtonLink } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/fields";
import type { LeadFormState, Values } from "@/lib/leads/forms";

export type LeadAction = (state: LeadFormState, form: FormData) => Promise<LeadFormState>;
type Country = { code: string; name: string };
type PartProps = { values: Values; errors: Values };

export function FormNotice({ state }: { state: LeadFormState }) {
  const wrong = Object.keys(state.errors ?? {}).length > 0;
  const text = state.error ?? (wrong ? "Not saved yet. Check the marked boxes." : null);
  return (
    <div role="alert" className="font-semibold text-danger">
      {text}
      {state.existing && (
        <p>
          <Link href={state.existing.href} className="inline-block py-2.5 text-brand underline hover:text-brand-dark">
            Open {state.existing.name}
          </Link>
        </p>
      )}
    </div>
  );
}

function CompanyFields({ values, errors, countries }: PartProps & { countries: Country[] }) {
  return (
    <>
      <Input label="Company" name="name" defaultValue={values.name} error={errors.name} maxLength={200} required />
      <Input
        label="Website"
        name="website"
        defaultValue={values.website}
        error={errors.website}
        maxLength={300}
        placeholder="northline.com"
        autoCapitalize="none"
        spellCheck={false}
      />
      <Select key={values.country} label="Country" name="country" defaultValue={values.country ?? ""} error={errors.country}>
        <option value="">Not known</option>
        {countries.map(({ code, name }) => (
          <option key={code} value={code}>{name}</option>
        ))}
      </Select>
      <Input label="City" name="city" defaultValue={values.city} error={errors.city} maxLength={120} />
      <Input label="Buyer type" name="buyer_type" defaultValue={values.buyer_type} error={errors.buyer_type} maxLength={120} placeholder="Clothing brand" />
    </>
  );
}

function ContactFields({ values, errors }: PartProps) {
  return (
    <>
      <Input label="Contact name" name="full_name" defaultValue={values.full_name} error={errors.full_name} maxLength={120} autoComplete="off" />
      <Input label="Role" name="role" defaultValue={values.role} error={errors.role} maxLength={120} placeholder="Owner" />
      <Input label="Email" name="email" type="text" inputMode="email" defaultValue={values.email} error={errors.email} maxLength={254} autoComplete="off" autoCapitalize="none" spellCheck={false} />
      <Input label="Phone" name="phone" type="tel" defaultValue={values.phone} error={errors.phone} maxLength={40} autoComplete="off" />
      <Input label="Social link" name="social_url" defaultValue={values.social_url} error={errors.social_url} maxLength={300} placeholder="@shop or a full link" autoCapitalize="none" spellCheck={false} />
      <Input
        label="Where you found them"
        name="source_url"
        defaultValue={values.source_url}
        error={errors.source_url}
        hint="A web address, or a few words like: trade fair in Dallas."
        maxLength={500}
        required
      />
    </>
  );
}

type LeadFormProps = {
  action: LeadAction;
  parts: "lead" | "company" | "contact";
  saveLabel: string;
  backHref: string;
  start?: Values;
  countries?: Country[];
};

export function LeadForm({ action, parts, saveLabel, backHref, start = {}, countries = [] }: LeadFormProps) {
  const [state, submit, pending] = useActionState(action, {});
  const values = state.values ?? start;
  const errors = state.errors ?? {};
  const group = (title: string, children: ReactNode) => (
    <fieldset className="min-w-0">
      <legend className="mb-3 text-heading-phone font-bold md:text-heading">{title}</legend>
      <div className="grid gap-5 lg:grid-cols-2">{children}</div>
    </fieldset>
  );
  return (
    <form action={submit} noValidate className="space-y-8 rounded-panel-phone bg-white p-4.5 md:rounded-panel md:px-7 md:py-6.5">
      {parts !== "contact" && group("Company", <CompanyFields values={values} errors={errors} countries={countries} />)}
      {parts !== "company" && group("Contact", <ContactFields values={values} errors={errors} />)}
      {parts === "company" && <Textarea label="Notes" name="notes" defaultValue={values.notes} error={errors.notes} maxLength={5000} />}
      <FormNotice state={state} />
      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={pending}>{pending ? "Saving" : saveLabel}</Button>
        <ButtonLink href={backHref} look="outline">Cancel</ButtonLink>
      </div>
    </form>
  );
}
