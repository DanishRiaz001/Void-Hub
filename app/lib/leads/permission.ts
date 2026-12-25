import { countryName } from "./countries";

export type CountryRule = "allowed" | "check" | "blocked";

export type Permission = {
  mayEmail: boolean;
  text: string;
  canConfirm: boolean;
};

type Facts = {
  stopped: boolean;
  addressBlocked: boolean;
  country: string | null;
  rule: CountryRule | undefined;
  permissionOk: boolean;
};

// The same order as claim_next_message in the database: a stop first, then the country, then the person.
export function permissionFor({ stopped, addressBlocked, country, rule = "check", permissionOk }: Facts): Permission {
  const no = (text: string) => ({ mayEmail: false, text, canConfirm: false });
  if (stopped) return no("No. Do not contact");
  if (addressBlocked) return no("No. This email address is blocked");
  const place = country ? countryName(country) : null;
  if (rule === "blocked") return no(`No. We do not email ${place}`);
  if (rule === "allowed") return { mayEmail: true, text: `Yes, ${place}`, canConfirm: false };
  if (permissionOk) return { mayEmail: true, text: "Yes, permission given", canConfirm: false };
  return {
    mayEmail: false,
    text: place ? `Not yet. ${place} needs permission first` : "Not yet. The country is missing",
    canConfirm: true,
  };
}
