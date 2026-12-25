import { countryCode } from "@/lib/csv/clean";

const names = new Intl.DisplayNames(["en"], { type: "region" });
const letters = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"];

export const countries = letters
  .flatMap((first) => letters.map((second) => first + second))
  .filter((code) => countryCode(code) === code)
  .map((code) => ({ code, name: names.of(code) ?? code }))
  .sort((a, b) => a.name.localeCompare(b.name, "en"));

export const isCountry = (code: string) => countries.some((country) => country.code === code);

export const countryName = (code: string) => countries.find((country) => country.code === code)?.name ?? code;

export const placeText = (city: string | null, country: string | null) => [city, country].filter(Boolean).join(", ");
