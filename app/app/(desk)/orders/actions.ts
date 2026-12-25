"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { centsToDecimal, formatMoney, toCents, totalCents } from "@/lib/quote/money";
import { quoteDateProblems } from "@/lib/quote/dates";
import { changeOrder, moveCompany, record, type OrderRef } from "@/lib/orders/change";
import {
  changeQuoteForm,
  confirmQuoteForm,
  firstProblem,
  newQuoteForm,
  orderId,
  photoFile,
  photoPaths,
  readForm,
  sampleForm,
  shippingForm,
} from "@/lib/orders/forms";
import { loadLead, loadOrder, loadProducts } from "@/lib/orders/load";
import { maxPhotos, photoTypes } from "@/lib/orders/photo-rules";
import { plainError } from "@/lib/orders/problems";
import { orderText, showDate, today } from "@/lib/orders/show";
import { sampleIsSettled } from "@/lib/orders/steps";
import { lacksCertificate, type FormState, type FullOrder } from "@/lib/orders/types";
import { requireWorkspace } from "@/lib/workspace";

const notFound = "This order was not found.";
const needsCertificate = "This product needs a certificate first. Upload it in Products.";
const now = () => new Date().toISOString();
const name = (order: FullOrder) => orderText(order.quantity, order.quoted_product_name ?? order.products?.name);

async function open(ref: { id: string; version?: number }) {
  const desk = await requireWorkspace();
  const id = orderId.safeParse(ref?.id);
  const order = id.success ? await loadOrder(desk, id.data) : null;
  if (order && ref.version !== undefined && ref.version !== order.version) revalidatePath(`/orders/${order.id}`);
  return { desk, order };
}

export async function makeQuote(_previous: FormState, form: FormData): Promise<FormState> {
  const desk = await requireWorkspace();
  const read = readForm(newQuoteForm, form);
  if (!read.success) return { error: firstProblem(read.error) };
  const { company, product: productId, quantity } = read.data;

  const [lead, products] = await Promise.all([loadLead(desk, company), loadProducts(desk)]);
  if (!lead) return { error: "This lead was not found." };
  if (lead.status === "stopped") return { error: "This lead asked for no contact, so you cannot make a quote." };
  const product = products.find(({ id }) => id === productId);
  if (!product) return { error: "This product was not found." };
  if (lacksCertificate(product)) return { error: needsCertificate };

  const { data, error } = await desk.supabase
    .from("orders")
    .insert({ workspace_id: desk.workspace.id, company_id: lead.id, product_id: product.id, quantity, currency: product.currency })
    .select("id")
    .single<{ id: string }>();
  if (error) return { error: plainError(error) };
  await record(desk, lead.id, "Quote made", `${orderText(quantity, product.name)}. The price is not confirmed yet.`);
  revalidatePath("/orders");
  redirect(`/orders/${data.id}`);
}

export async function changeQuote(ref: OrderRef, _previous: FormState, form: FormData): Promise<FormState> {
  const { desk, order } = await open(ref);
  if (!order) return { error: notFound };
  const read = readForm(changeQuoteForm, form);
  if (!read.success) return { error: firstProblem(read.error) };
  const product = (await loadProducts(desk)).find(({ id }) => id === read.data.product);
  if (!product) return { error: "This product was not found." };
  if (lacksCertificate(product)) return { error: needsCertificate };

  const same = product.id === order.product_id && read.data.quantity === order.quantity;
  const { error } = await changeOrder(
    desk,
    ref,
    {
      product_id: product.id,
      quantity: read.data.quantity,
      currency: product.currency,
      ...(same && product.currency === order.currency ? {} : { unit_price: null }),
      stage: "quote",
      quote_approved_at: null,
    },
    {
      action: "Quote changed",
      detail: () => `${orderText(read.data.quantity, product.name)}. The price must be confirmed again.`,
    },
  );
  return { error };
}

export async function confirmQuote(ref: OrderRef, _previous: FormState, form: FormData): Promise<FormState> {
  const { desk, order } = await open(ref);
  if (!order) return { error: notFound };
  if (order.quote_approved_at) return { error: "This quote is already confirmed." };
  if (!order.products) return { error: "Choose a product first." };
  if (lacksCertificate(order.products)) return { error: needsCertificate };
  const read = readForm(confirmQuoteForm, form);
  if (!read.success) return { error: firstProblem(read.error) };
  const { price, currency, delivery, terms, validUntil } = read.data;
  if (currency !== order.products.currency) {
    revalidatePath(`/orders/${order.id}`);
    return { error: `The product is now priced in ${order.products.currency}. Check the price and try again.` };
  }
  const day = today();
  const [dateProblem] = quoteDateProblems({
    today: day,
    validUntil: validUntil ?? day,
    deliveryDate: delivery,
    leadTimeDays: order.products.lead_time_days,
  });
  if (dateProblem) return { error: dateProblem };

  const cents = toCents(price);
  const { error } = await changeOrder(
    desk,
    ref,
    {
      unit_price: centsToDecimal(cents) as unknown as number,
      currency,
      delivery_date: delivery,
      payment_terms: terms,
      valid_until: validUntil,
      quote_approved_at: now(),
    },
    {
      action: "Quote confirmed",
      detail: ({ quantity }) =>
        `${name(order)} at ${formatMoney(cents, currency)} each, ${formatMoney(totalCents(cents, quantity), currency)} in total. Delivery ${showDate(delivery)}.`,
    },
  );
  return { error };
}

export async function startSample(ref: OrderRef): Promise<FormState> {
  const { desk, order } = await open(ref);
  if (!order) return { error: notFound };
  const { order: changed, error } = await changeOrder(desk, ref, { stage: "sample" }, { action: "Sample started", detail: () => name(order) });
  if (!changed) return { error };
  const moved = await moveCompany(desk, order.company_id, "sample");
  return { error: error ?? moved.error };
}

export async function skipSample(ref: OrderRef, _previous: FormState, form: FormData): Promise<FormState> {
  const { desk, order } = await open(ref);
  if (!order) return { error: notFound };
  if (form.get("sure") !== "on") return { error: "Tick the box to skip the sample." };
  const { error } = await changeOrder(
    desk,
    ref,
    { stage: "deposit", sample_skipped_at: now() },
    { action: "Sample skipped", detail: () => name(order) },
  );
  return { error };
}

export async function sendSample(ref: OrderRef, _previous: FormState, form: FormData): Promise<FormState> {
  const { desk, order } = await open(ref);
  if (!order) return { error: notFound };
  if (order.stage !== "sample" || order.sample_sent_at) return { error: "This order is not waiting for a sample." };
  const read = readForm(sampleForm, form);
  if (!read.success) return { error: firstProblem(read.error) };
  const { courier, tracking, due } = read.data;
  if (due && due < today()) return { error: "The day the sample arrives is in the past." };
  const { error } = await changeOrder(
    desk,
    ref,
    { sample_courier: courier, sample_tracking_number: tracking, sample_due_date: due, sample_sent_at: now() },
    { action: "Sample sent", detail: () => `${name(order)}. ${[courier, tracking].filter(Boolean).join(", ")}` },
  );
  return { error };
}

export async function acceptSample(ref: OrderRef): Promise<FormState> {
  const { desk, order } = await open(ref);
  if (!order) return { error: notFound };
  const { error } = await changeOrder(
    desk,
    ref,
    { stage: "deposit", sample_accepted_at: now() },
    { action: "Sample accepted by the buyer", detail: () => name(order) },
  );
  return { error };
}

export async function goToDeposit(ref: OrderRef): Promise<FormState> {
  const { desk, order } = await open(ref);
  if (!order) return { error: notFound };
  if (!sampleIsSettled(order)) return { error: "The buyer must accept the sample first, or you must choose to skip it." };
  const { error } = await changeOrder(desk, ref, { stage: "deposit" }, { action: "Waiting for the deposit", detail: () => name(order) });
  return { error };
}

export async function markDeposit(ref: OrderRef, _previous: FormState, form: FormData): Promise<FormState> {
  const { desk, order } = await open(ref);
  if (!order) return { error: notFound };
  if (form.get("sure") !== "on") return { error: "Tick the box when the deposit is in your account." };
  if (order.deposit_received_at) return { error: "The deposit is already marked as received." };
  const { order: changed, error } = await changeOrder(
    desk,
    ref,
    { deposit_received_at: now() },
    { action: "Deposit received", detail: () => name(order) },
  );
  if (!changed) return { error };
  const moved = await moveCompany(desk, order.company_id, "won");
  return { error: error ?? moved.error };
}

export async function startMaking(ref: OrderRef): Promise<FormState> {
  const { desk, order } = await open(ref);
  if (!order) return { error: notFound };
  const { error } = await changeOrder(desk, ref, { stage: "making" }, { action: "Making started", detail: () => name(order) });
  return { error };
}

export async function startPhoto(id: string, file: { type: string; size: number }): Promise<{ url: string; path: string } | { error: string }> {
  const { desk, order } = await open({ id });
  if (!order) return { error: notFound };
  if (order.stage !== "making") return { error: "Photos can change only while the order is being made." };
  if (order.quality_photo_paths.length >= maxPhotos) return { error: `An order can have ${maxPhotos} photos at most.` };
  const read = photoFile.safeParse(file);
  if (!read.success) return { error: firstProblem(read.error) };
  const path = `${desk.workspace.id}/${order.id}/${crypto.randomUUID()}.${photoTypes[read.data.type]}`;
  const { data, error } = await desk.supabase.storage.from("quality-photos").createSignedUploadUrl(path);
  return error ? { error: "The photo could not be added. Wait a minute and try again." } : { url: data.signedUrl, path };
}

export async function savePhotos(id: string, paths: string[]): Promise<FormState> {
  const read = photoPaths.safeParse(paths);
  if (!read.success) return { error: "Choose at least one photo." };
  const added = [...new Set(read.data)];
  const { desk, order } = await open({ id });
  if (!order) return { error: notFound };

  const folder = `${desk.workspace.id}/${order.id}`;
  const { data: files, error: unread } = await desk.supabase.storage.from("quality-photos").list(folder, { limit: 1000 });
  const stored = new Set(files?.map((file) => `${folder}/${file.name}`));
  if (unread || added.some((path) => !stored.has(path))) return { error: "A photo did not arrive. Add it again." };

  let latest: FullOrder | null = order;
  for (let attempt = 0; attempt < 5 && latest; attempt++) {
    const all: string[] = [...new Set([...latest.quality_photo_paths, ...added])];
    if (all.length > maxPhotos) return { error: `An order can have ${maxPhotos} photos at most.` };
    const fresh = all.length - latest.quality_photo_paths.length;
    if (fresh === 0) return {};
    const { order: changed, error } = await changeOrder(
      desk,
      { id: order.id, version: latest.version },
      { quality_photo_paths: all },
      { action: "Quality photos added", detail: () => `${name(order)}. ${fresh} ${fresh === 1 ? "photo" : "photos"} added.` },
    );
    if (changed) return { error };
    const before: number = latest.version;
    latest = await loadOrder(desk, order.id);
    if (latest?.version === before) return { error };
  }
  return { error: "The photos could not be saved. Try again." };
}

export async function removePhoto(ref: OrderRef, path: string): Promise<FormState> {
  const { desk, order } = await open(ref);
  if (!order || !order.quality_photo_paths.includes(path)) return { error: "This photo was not found." };
  const { order: changed, error } = await changeOrder(
    desk,
    ref,
    { quality_photo_paths: order.quality_photo_paths.filter((kept) => kept !== path) },
    { action: "Quality photo removed", detail: () => name(order) },
  );
  if (changed) await desk.supabase.storage.from("quality-photos").remove([path]);
  return { error };
}

export async function approvePhotos(ref: OrderRef): Promise<FormState> {
  const { desk, order } = await open(ref);
  if (!order) return { error: notFound };
  if (order.quality_approved_at) return { error: "The photos are already approved." };
  const { error } = await changeOrder(
    desk,
    ref,
    { quality_approved_at: now() },
    { action: "Quality photos approved", detail: () => name(order) },
  );
  return { error };
}

export async function markBalance(ref: OrderRef, _previous: FormState, form: FormData): Promise<FormState> {
  const { desk, order } = await open(ref);
  if (!order) return { error: notFound };
  if (form.get("sure") !== "on") return { error: "Tick the box when the balance is in your account." };
  if (order.balance_received_at) return { error: "The balance is already marked as received." };
  const { error } = await changeOrder(
    desk,
    ref,
    { balance_received_at: now() },
    { action: "Balance received", detail: () => name(order) },
  );
  return { error };
}

export async function shipOrder(ref: OrderRef, _previous: FormState, form: FormData): Promise<FormState> {
  const { desk, order } = await open(ref);
  if (!order) return { error: notFound };
  const read = readForm(shippingForm, form);
  if (!read.success) return { error: firstProblem(read.error) };
  const { courier, tracking } = read.data;
  const correcting = order.stage === "shipped";
  const { error } = await changeOrder(
    desk,
    ref,
    { courier, tracking_number: tracking, stage: "shipped" },
    { action: correcting ? "Tracking changed" : "Order shipped", detail: () => `${name(order)}. ${courier}, ${tracking}` },
  );
  return { error };
}

export async function finishOrder(ref: OrderRef): Promise<FormState> {
  const { desk, order } = await open(ref);
  if (!order) return { error: notFound };
  const { error } = await changeOrder(desk, ref, { stage: "done" }, { action: "Order delivered", detail: () => name(order) });
  return { error };
}
