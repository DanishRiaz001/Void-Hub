export const today = (now = new Date()) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);

export const showDate = (date: string) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "numeric", month: "long", year: "numeric" }).format(
    new Date(`${date}T00:00:00Z`),
  );

export const showDay = (date: string) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "numeric", month: "long" }).format(new Date(`${date}T00:00:00Z`));

export const showMoment = (moment: string) => showDate(today(new Date(moment)));

export const showCount = (count: number) => String(count).replace(/\B(?=(\d{3})+$)/g, ",");

export const orderText = (quantity: number, productName: string | null | undefined) =>
  `${showCount(quantity)} x ${productName ?? "no product chosen"}`;
