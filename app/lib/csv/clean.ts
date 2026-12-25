import { z } from "zod";
import { toPlainDomain } from "@/lib/search/domain";

const emailShape = z.email().max(254);

const blankWords = new Set(["", "-", "--", "n/a", "na", "none", "null", "unknown"]);

export function isBlank(text: string): boolean {
  return blankWords.has(text.trim().toLowerCase());
}

export function cleanEmail(text: string): string | null {
  const parsed = emailShape.safeParse(text.trim().toLowerCase());
  return parsed.success ? parsed.data : null;
}

const domainShape = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:[a-z]{2,63}|xn--[a-z0-9-]{1,59})$/;

export function cleanDomain(text: string): string | null {
  const address = text.trim().replace(/^(?:https?:)?\/*/i, "");
  const host = address.split(/[/?#\\]/, 1)[0];
  if (!host || /[\s@%]/.test(host)) return null;
  let domain: string;
  try {
    domain = new URL(`http://${host}`).hostname;
  } catch {
    return null;
  }
  domain = domain.replace(/\.$/, "").replace(/^(?:www\.)+/, "");
  return domain.length <= 253 && domainShape.test(domain) ? toPlainDomain(domain) : null;
}

const freeMailDomains = new Set(
  `gmail.com googlemail.com ymail.com rocketmail.com msn.com icloud.com me.com mac.com mail.com email.com
  proton.me protonmail.com protonmail.ch pm.me tutanota.com tutanota.de tuta.io tuta.com zoho.com zohomail.com
  hey.com fastmail.com fastmail.fm hushmail.com inbox.com web.de t-online.de freenet.de arcor.de online.de
  posteo.de mailbox.org orange.fr wanadoo.fr free.fr laposte.net sfr.fr neuf.fr bbox.fr libero.it virgilio.it
  tiscali.it alice.it tin.it btinternet.com sky.com virginmedia.com ntlworld.com talktalk.net blueyonder.co.uk
  comcast.net verizon.net att.net sbcglobal.net bellsouth.net cox.net charter.net earthlink.net optonline.net
  rogers.com shaw.ca telus.net sympatico.ca videotron.ca bigpond.com optusnet.com.au telenet.be skynet.be
  ziggo.nl kpnmail.nl planet.nl hetnet.nl xs4all.nl home.nl online.no telia.com bredband.net bluewin.ch
  sapo.pt terra.es telefonica.net seznam.cz wp.pl o2.pl onet.pl interia.pl mail.ru bk.ru list.ru inbox.ru
  inbox.lv abv.bg rediffmail.com qq.com 163.com 126.com naver.com hanmail.net`.split(/\s+/),
);
const freeMailFamilies = /^(?:yahoo|hotmail|outlook|live|gmx|aol|yandex)\.(?:com?\.)?[a-z]{2,3}$/;

export function isFreeMail(domain: string): boolean {
  return freeMailDomains.has(domain) || freeMailFamilies.test(domain);
}

const socialSites =
  `instagram.com facebook.com fb.com fb.me linkedin.com twitter.com x.com tiktok.com youtube.com youtu.be
  pinterest.com pinterest.co.uk threads.net threads.com snapchat.com linktr.ee wa.me whatsapp.com t.me`.split(/\s+/);
const sharedShops = new Set(
  `etsy.com ebay.com ebay.co.uk ebay.de amazon.com amazon.co.uk amazon.de amazon.ca depop.com faire.com
  ankorstore.com alibaba.com aliexpress.com zalando.com zalando.de google.com maps.google.com goo.gl
  maps.app.goo.gl sites.google.com bit.ly yelp.com`.split(/\s+/),
);

export function isSocialSite(domain: string): boolean {
  return socialSites.some((site) => domain === site || domain.endsWith(`.${site}`));
}

export function companyDomain(website: string, email: string | null): string | null {
  const own = cleanDomain(website);
  if (own && !isFreeMail(own) && !isSocialSite(own) && !sharedShops.has(own)) return own;
  const fromEmail = email ? cleanDomain(email.slice(email.lastIndexOf("@") + 1)) : null;
  return fromEmail && !isFreeMail(fromEmail) ? fromEmail : null;
}

export function webAddress(text: string): string | null {
  const trimmed = text.trim();
  if (/\s/.test(trimmed)) return null;
  const address = /^www\./i.test(trimmed) ? `https://${trimmed}` : trimmed;
  if (!/^https?:\/\//i.test(address)) return null;
  return URL.canParse(address) && cleanDomain(address) ? address : null;
}

export function socialAddress(text: string, isInstagram: boolean): string | null {
  const trimmed = text.trim();
  const full = webAddress(trimmed);
  if (full) return full;
  const domain = cleanDomain(trimmed);
  if (domain && isSocialSite(domain)) return webAddress(`https://${trimmed}`);
  const handle = /^@?([a-z0-9._]{1,30})$/i.exec(trimmed);
  return isInstagram && handle ? `https://www.instagram.com/${handle[1]}` : null;
}

const countryCodes =
  `AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ
  CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR
  GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP
  KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT
  MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW
  SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG
  UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW`.split(/\s+/);

const countryAliases: Record<string, string> = {
  usa: "US", "united states of america": "US",
  uk: "GB", "great britain": "GB", britain: "GB", england: "GB", scotland: "GB", wales: "GB",
  "northern ireland": "GB", gbr: "GB", can: "CA",
  deutschland: "DE", deu: "DE", ger: "DE", osterreich: "AT", oesterreich: "AT", aut: "AT",
  schweiz: "CH", suisse: "CH", svizzera: "CH", holland: "NL", nederland: "NL", belgie: "BE", belgique: "BE",
  italia: "IT", espana: "ES", sverige: "SE", norge: "NO", danmark: "DK", suomi: "FI", polska: "PL",
  "czech republic": "CZ", turkey: "TR", turkiye: "TR", uae: "AE", "hong kong": "HK", macau: "MO",
  "south korea": "KR", "republic of ireland": "IE",
};

function plainWords(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/\./g, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^the /, "");
}

// Georgia and Jersey can also mean the US state, so a person must decide.
const unclearCountries = new Set(["georgia", "jersey"]);

const countryNames = new Map(
  countryCodes.map((code) => [
    plainWords(new Intl.DisplayNames(["en"], { type: "region" }).of(code) ?? code),
    code,
  ]),
);

export function countryCode(text: string): string | null {
  const words = plainWords(text);
  if (unclearCountries.has(words)) return null;
  if (Object.hasOwn(countryAliases, words)) return countryAliases[words];
  const code = words.toUpperCase();
  return countryCodes.includes(code) ? code : (countryNames.get(words) ?? null);
}

export function dateFrom(text: string, now: Date): string | null {
  const trimmed = text.trim();
  const isMilliseconds = /^\d{12,13}$/.test(trimmed);
  if (!isMilliseconds && !/^\d{4}-\d{2}-\d{2}(?:[T ].*)?$/.test(trimmed)) return null;
  const time = isMilliseconds ? Number(trimmed) : Date.parse(trimmed);
  if (!Number.isFinite(time) || time > now.getTime() || time < Date.UTC(2000, 0, 1)) return null;
  return new Date(time).toISOString();
}
