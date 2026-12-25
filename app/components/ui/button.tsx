import Link from "next/link";
import type { ComponentProps } from "react";

const base =
  "inline-flex min-h-12 cursor-pointer items-center justify-center rounded-button px-5.5 py-2 text-center font-semibold disabled:cursor-not-allowed disabled:opacity-60";

const looks = {
  primary: "bg-brand text-white hover:bg-brand-dark",
  act: "bg-act text-ink hover:bg-act-dark",
  outline: "border-[1.5px] border-outline bg-white text-ink hover:bg-page",
};

type Look = { look?: keyof typeof looks };

export function Button({ look = "primary", type = "button", className = "", ...props }: ComponentProps<"button"> & Look) {
  return <button type={type} className={`${base} ${looks[look]} ${className}`} {...props} />;
}

export function ButtonLink({ look = "primary", className = "", ...props }: ComponentProps<typeof Link> & Look) {
  return <Link className={`${base} ${looks[look]} ${className}`} {...props} />;
}
