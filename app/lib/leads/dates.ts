const timeZone = "Asia/Karachi";
const short = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone });
const long = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone });

export function shortDate(value: string, now: Date): string {
  const date = new Date(value);
  const thisYear = long.format(date).slice(-4) === long.format(now).slice(-4);
  return (thisYear ? short : long).format(date);
}
