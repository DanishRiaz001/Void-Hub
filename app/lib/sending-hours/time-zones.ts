export const defaultTimeZone = "America/New_York";

const wholeCountries: Record<string, string> = {
  GB: "Europe/London", IE: "Europe/Dublin", FR: "Europe/Paris", BE: "Europe/Brussels", NL: "Europe/Amsterdam",
  LU: "Europe/Luxembourg", DE: "Europe/Berlin", AT: "Europe/Vienna", CH: "Europe/Zurich", LI: "Europe/Vaduz",
  IT: "Europe/Rome", SM: "Europe/San_Marino", MT: "Europe/Malta", MC: "Europe/Monaco", AD: "Europe/Andorra",
  DK: "Europe/Copenhagen", SE: "Europe/Stockholm", NO: "Europe/Oslo", FI: "Europe/Helsinki", IS: "Atlantic/Reykjavik",
  PL: "Europe/Warsaw", CZ: "Europe/Prague", SK: "Europe/Bratislava", HU: "Europe/Budapest", SI: "Europe/Ljubljana",
  HR: "Europe/Zagreb", BA: "Europe/Sarajevo", RS: "Europe/Belgrade", ME: "Europe/Podgorica", MK: "Europe/Skopje",
  AL: "Europe/Tirane", GR: "Europe/Athens", BG: "Europe/Sofia", RO: "Europe/Bucharest", EE: "Europe/Tallinn",
  LV: "Europe/Riga", LT: "Europe/Vilnius", TR: "Europe/Istanbul", IL: "Asia/Jerusalem", JO: "Asia/Amman",
  LB: "Asia/Beirut", AE: "Asia/Dubai", SA: "Asia/Riyadh", QA: "Asia/Qatar", KW: "Asia/Kuwait", BH: "Asia/Bahrain",
  OM: "Asia/Muscat", PK: "Asia/Karachi", IN: "Asia/Kolkata", BD: "Asia/Dhaka", LK: "Asia/Colombo", SG: "Asia/Singapore",
  MY: "Asia/Kuala_Lumpur", TH: "Asia/Bangkok", VN: "Asia/Ho_Chi_Minh", PH: "Asia/Manila", HK: "Asia/Hong_Kong",
  TW: "Asia/Taipei", JP: "Asia/Tokyo", KR: "Asia/Seoul", ZA: "Africa/Johannesburg", KE: "Africa/Nairobi",
  NG: "Africa/Lagos", EG: "Africa/Cairo", MA: "Africa/Casablanca", TN: "Africa/Tunis", AR: "America/Argentina/Buenos_Aires",
};

type Regions = {
  names: Record<string, string>;
  zones: Record<string, string>;
  cities: Record<string, { zone: string; region: string }>;
};

function cities(zone: string, region: string, names: string): [string, { zone: string; region: string }][] {
  return names.split(", ").map((name) => [name, { zone, region }]);
}

const unitedStates: Regions = {
  names: {
    alabama: "al", alaska: "ak", arizona: "az", arkansas: "ar", california: "ca", colorado: "co", connecticut: "ct",
    delaware: "de", florida: "fl", georgia: "ga", hawaii: "hi", idaho: "id", illinois: "il", indiana: "in", iowa: "ia",
    kansas: "ks", kentucky: "ky", louisiana: "la", maine: "me", maryland: "md", massachusetts: "ma", michigan: "mi",
    minnesota: "mn", mississippi: "ms", missouri: "mo", montana: "mt", nebraska: "ne", nevada: "nv",
    "new hampshire": "nh", "new jersey": "nj", "new mexico": "nm", "new york": "ny", "north carolina": "nc",
    "north dakota": "nd", ohio: "oh", oklahoma: "ok", oregon: "or", pennsylvania: "pa", "rhode island": "ri",
    "south carolina": "sc", "south dakota": "sd", tennessee: "tn", texas: "tx", utah: "ut", vermont: "vt",
    virginia: "va", washington: "wa", "west virginia": "wv", wisconsin: "wi", wyoming: "wy",
  },
  zones: {
    al: "America/Chicago", ar: "America/Chicago", il: "America/Chicago", ia: "America/Chicago", la: "America/Chicago",
    mn: "America/Chicago", ms: "America/Chicago", mo: "America/Chicago", ok: "America/Chicago", wi: "America/Chicago",
    co: "America/Denver", mt: "America/Denver", nm: "America/Denver", ut: "America/Denver", wy: "America/Denver",
    ca: "America/Los_Angeles", wa: "America/Los_Angeles", hi: "Pacific/Honolulu",
  },
  cities: Object.fromEntries([
    ...cities("America/Los_Angeles", "ca", "los angeles, san francisco, san diego, sacramento"),
    ...cities("America/Los_Angeles", "wa", "seattle"),
    ...cities("America/Los_Angeles", "nv", "las vegas, reno"),
    ...cities("America/Los_Angeles", "or", "portland, eugene"),
    ...cities("America/Phoenix", "az", "phoenix, tucson, scottsdale, tempe, mesa"),
    ...cities("America/Denver", "co", "denver"),
    ...cities("America/Denver", "ut", "salt lake city"),
    ...cities("America/Denver", "tx", "el paso"),
    ...cities("America/Boise", "id", "boise"),
    ...cities("America/Chicago", "il", "chicago"),
    ...cities("America/Chicago", "tx", "houston, dallas, austin, san antonio, fort worth"),
    ...cities("America/Chicago", "tn", "nashville, memphis"),
    ...cities("America/Chicago", "la", "new orleans"),
    ...cities("America/Chicago", "mn", "minneapolis"),
    ...cities("America/Chicago", "wi", "milwaukee"),
    ...cities("America/Chicago", "ne", "omaha, lincoln"),
    ...cities("America/Chicago", "ks", "wichita"),
    ...cities("America/Anchorage", "ak", "anchorage"),
    ...cities("Pacific/Honolulu", "hi", "honolulu"),
  ]),
};

const canada: Regions = {
  names: {
    alberta: "ab", "british columbia": "bc", manitoba: "mb", "new brunswick": "nb", "nova scotia": "ns",
    ontario: "on", "prince edward island": "pe", quebec: "qc",
  },
  zones: {
    ab: "America/Edmonton", mb: "America/Winnipeg", nb: "America/Moncton", ns: "America/Halifax", pe: "America/Halifax",
  },
  cities: Object.fromEntries([
    ...cities("America/Toronto", "on", "toronto, ottawa, mississauga"),
    ...cities("America/Toronto", "qc", "montreal, quebec city"),
    ...cities("America/Vancouver", "bc", "vancouver, victoria"),
    ...cities("America/Edmonton", "ab", "calgary, edmonton"),
    ...cities("America/Winnipeg", "mb", "winnipeg"),
    ...cities("America/Halifax", "ns", "halifax"),
  ]),
};

const elsewhere: Record<string, Regions> = {
  US: unitedStates,
  CA: canada,
  ES: { names: {}, zones: {}, cities: Object.fromEntries(cities("Europe/Madrid", "", "madrid, barcelona, valencia, seville, sevilla, bilbao, malaga")) },
  PT: { names: {}, zones: {}, cities: Object.fromEntries(cities("Europe/Lisbon", "", "lisbon, lisboa, porto, braga")) },
  NZ: { names: {}, zones: {}, cities: Object.fromEntries(cities("Pacific/Auckland", "", "auckland, wellington, christchurch")) },
  AU: {
    names: {},
    zones: {},
    cities: Object.fromEntries([
      ...cities("Australia/Sydney", "", "sydney, canberra"),
      ...cities("Australia/Melbourne", "", "melbourne"),
      ...cities("Australia/Brisbane", "", "brisbane, gold coast"),
      ...cities("Australia/Adelaide", "", "adelaide"),
      ...cities("Australia/Perth", "", "perth"),
    ]),
  },
};

// These names are also well-known cities elsewhere in the same country, so they need the state.
const needRegion = new Set(["portland", "eugene", "mesa", "lincoln", "victoria"]);

const countryWords: Record<string, string[]> = { US: ["us", "usa", "united states"], CA: ["ca", "canada"] };

function plain(text: string | null | undefined): string {
  return (text ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\./g, "").trim();
}

export type BuyerPlace = { country?: string | null; city?: string | null; state?: string | null };

export function buyerTimeZone({ country, city, state }: BuyerPlace): string {
  const code = (country ?? "").trim().toUpperCase();
  if (Object.hasOwn(wholeCountries, code)) return wholeCountries[code];
  if (!Object.hasOwn(elsewhere, code)) return defaultTimeZone;

  const { names, zones, cities: known } = elsewhere[code];
  const [cityName, afterComma = ""] = plain(city).split(/\s*,\s*/);
  const written = plain(state) || afterComma.replace(/\s+\d{5}(?:-\d{4})?$/, "");
  const regionText = countryWords[code]?.includes(written) ? "" : written;
  const region = Object.hasOwn(names, regionText) ? names[regionText] : regionText;
  const place = Object.hasOwn(known, cityName) ? known[cityName] : null;

  if (region) {
    if (Object.hasOwn(zones, region)) return zones[region];
    return place && (place.region === region || !place.region) ? place.zone : defaultTimeZone;
  }
  return place && !needRegion.has(cityName) ? place.zone : defaultTimeZone;
}
