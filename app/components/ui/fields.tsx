import { useId, type ComponentProps, type ReactNode } from "react";

type FieldText = { label: string; hint?: string; error?: string };

const box = "block w-full rounded-button border-[1.5px] bg-white text-ink placeholder:text-quiet";
const edge = (error?: string) => (error ? "border-danger" : "border-field");

function describe(id: string, { hint, error }: FieldText) {
  const ids = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ");
  return { id, "aria-invalid": error ? true : undefined, "aria-describedby": ids || undefined };
}

function Notes({ id, hint, error }: { id: string; hint?: string; error?: string }) {
  return (
    <>
      {hint && <p id={`${id}-hint`} className="mt-2 text-note text-quiet">{hint}</p>}
      {error && <p id={`${id}-error`} className="mt-2 text-note font-semibold text-danger">{error}</p>}
    </>
  );
}

function Field({ id, label, hint, error, children }: FieldText & { id: string; children: ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="mb-2 block font-semibold">{label}</label>
      {children}
      <Notes id={id} hint={hint} error={error} />
    </div>
  );
}

export function Input({ label, hint, error, ...props }: ComponentProps<"input"> & FieldText) {
  const text = { label, hint, error };
  const id = useId();
  return (
    <Field id={id} {...text}>
      <input className={`${box} ${edge(error)} min-h-12 px-4`} {...props} {...describe(id, text)} />
    </Field>
  );
}

export function Textarea({ label, hint, error, ...props }: ComponentProps<"textarea"> & FieldText) {
  const text = { label, hint, error };
  const id = useId();
  return (
    <Field id={id} {...text}>
      <textarea
        className={`${box} ${edge(error)} min-h-40 resize-y px-4.5 py-4 leading-[1.55]`}
        {...props}
        {...describe(id, text)}
      />
    </Field>
  );
}

export function Select({ label, hint, error, ...props }: ComponentProps<"select"> & FieldText) {
  const text = { label, hint, error };
  const id = useId();
  return (
    <Field id={id} {...text}>
      <div className="relative">
        <select
          className={`${box} ${edge(error)} min-h-12 appearance-none pr-11 pl-4`}
          {...props}
          {...describe(id, text)}
        />
        <svg
          aria-hidden="true"
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="pointer-events-none absolute top-3.5 right-3.5 text-quiet"
        >
          <path d="M5 9l7 7 7-7" />
        </svg>
      </div>
    </Field>
  );
}

export function Checkbox({ label, hint, error, ...props }: ComponentProps<"input"> & FieldText) {
  const text = { label, hint, error };
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="flex min-h-11 cursor-pointer items-center gap-2.5">
        <input type="checkbox" className="size-5 shrink-0 accent-brand" {...props} {...describe(id, text)} />
        <span>{label}</span>
      </label>
      <Notes id={id} hint={hint} error={error} />
    </div>
  );
}
