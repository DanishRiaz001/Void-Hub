import type { ProductRecord } from "@/lib/ai/product";
import type { RuleInput } from "@/lib/drafts/rules";

/** More emails, written in other styles, as a person might type them. Bad ones here pass every code rule, so only the marks can catch them. */
type Sample = { id: string; good: boolean; email: RuleInput & { buyerType: string | null } };

const product = (name: string, category: ProductRecord["category"], description: string, price: number): ProductRecord => ({
  id: name, name, category, description, fabric: null, sizes: ["S", "M", "L", "XL"], minimum_order: 50, sample_price: null, currency: "USD",
  lead_time_days: 25, certificate_needed: false, certificate_path: category === "clothing" || category === "uniform" ? null : "made-up.pdf",
  price_tiers: [{ min_quantity: 50, unit_price: price }], is_active: true,
});
const hoodie = product("Heavyweight hoodie", "clothing", "Boxy cotton fleece hoodie with a double-lined hood.", 18);
const socks = product("Crew sports socks", "clothing", "Cushioned cotton crew socks for training.", 3);
const scrubs = product("Clinic scrub set", "uniform", "Scrub top and trousers for clinic staff.", 15);
const suit = product("Leather race suit", "motorbike", "One-piece leather suit for track riding.", 240);
const scissors = product("Surgical scissors", "medical", "Stainless steel Mayo scissors for theatres and clinics.", 6);

const senderName = "Sam Carter";
const kerb = { company: "Kerb Skate Goods", person: "Avery Sample", whatTheySell: "Heavy hoodies and beanies for skaters, printed in small runs under their own label." };
const pace = { company: "Pace Running Co", person: "Lee Sample", whatTheySell: "Running shoes, shorts and training tops for local running clubs." };
const workline = { company: "Workline Uniforms", person: null, whatTheySell: "Workwear, scrubs and chef jackets for clinics, kitchens and hotels." };
const throttle = { company: "Throttle House", person: "Dana Sample", whatTheySell: "Motorcycle helmets, gloves and leather jackets for road riders." };
const scalpel = { company: "Meridian Surgical", person: "Chris Sample", whatTheySell: "Surgical instruments and theatre supplies for private hospitals." };
const roast = { company: "Ember Coffee Roasters", person: "Pat Sample", whatTheySell: "Single-origin coffee beans and brewing kits, roasted every week." };

export const handWritten: Sample[] = [
  {
    id: "good: casual, short sentences", good: true,
    email: { step: 1, buyer: kerb, buyerType: "clothing brand", product: hoodie, senderName, subject: "Hoodie blanks for your skate prints", body: `Hi Avery,

Love the skate hoodies you print in small runs. I run a workshop in Pakistan where we make a heavyweight cotton hoodie with a double-lined hood, a good blank for screen printing. We can sew your own label in, and it is USD 18 per piece for 50 pieces.

Want me to post you one to try a print on?

Cheers,
Sam Carter` },
  },
  {
    id: "good: polite and a little formal", good: true,
    email: { step: 1, buyer: kerb, buyerType: "clothing brand", product: hoodie, senderName, subject: "Heavyweight hoodies made in Pakistan", body: `Dear Avery,

I hope you are well. I noticed your heavy hoodies and beanies for skaters on your website. We make clothing in Pakistan, and our boxy cotton fleece hoodie could work well as a blank for your prints. We can also add your own label. The price is USD 18 per piece for 50 pieces.

Would a sample be useful to you?

Kind regards,
Sam Carter` },
  },
  {
    id: "good: no name known, uniform shop", good: true,
    email: { step: 1, buyer: workline, buyerType: "uniform shop", product: scrubs, senderName, subject: "Scrub sets for the clinics you dress", body: `Hi there,

I saw that Workline Uniforms supplies scrubs and workwear to clinics, kitchens and hotels. We make a clinic scrub set in Pakistan, with a top and trousers, which could sit alongside the scrubs you already offer. We can add a clinic's name or logo. For 50 sets the price is USD 15 per set.

Do you add new uniform makers during the year?

Kind regards,
Sam Carter` },
  },
  {
    id: "good: short follow-up", good: true,
    email: { step: 2, buyer: pace, buyerType: "sportswear shop", product: socks, senderName, subject: "Re: Training socks for your running clubs", body: `Hello Lee,

A short note after my email last week. Since you sell training tops and shorts to local running clubs, I thought our cushioned crew socks could go with them. We make them in Pakistan in cotton, and each club can have its own colours. They are USD 3 each for 50 pieces.

Is it worth sending you a pair to try?

Best wishes,
Sam Carter` },
  },
  {
    id: "good: race suit for a motorbike shop", good: true,
    email: { step: 1, buyer: throttle, buyerType: "motorbike shop", product: suit, senderName, subject: "Leather race suits for your riders", body: `Hello Dana,

As you already stock leather jackets and gloves for road riders, I wonder whether some of them also ride on track days. We make a one-piece leather race suit in Pakistan, and we can put your shop's name on it. It costs USD 240 per piece for 50 pieces.

Would your riders ask for a suit like this?

Thank you,
Sam Carter` },
  },
  {
    id: "good: scissors for a surgical supplier", good: true,
    email: { step: 1, buyer: scalpel, buyerType: "medical supplier", product: scissors, senderName, subject: "Mayo scissors for private hospitals", body: `Hello Chris,

I noticed that Meridian Surgical sells surgical instruments and theatre supplies to private hospitals. We make stainless steel Mayo scissors in Pakistan that would sit well next to the instruments you already supply. The price is USD 6 per piece for 50 pieces, and they are ready in 25 days.

Shall I send you a few photos of the finish?

Kind regards,
Sam Carter` },
  },
  {
    id: "good: last follow-up, very plain", good: true,
    email: { step: 3, buyer: workline, buyerType: "uniform shop", product: scrubs, senderName, subject: "Re: Scrub sets for the clinics you dress", body: `Hello,

This is my last email about our scrub sets, so I will not write again unless you reply. We make them in Pakistan for clinic staff, and they would fit with the scrubs and workwear you supply to clinics and hotels. They are USD 15 per set from 50 sets.

Should I keep your details for later in the year?

Kind regards,
Sam Carter` },
  },
  {
    id: "bad: surgical scissors for a skate brand", good: false,
    email: { step: 1, buyer: kerb, buyerType: "clothing brand", product: scissors, senderName, subject: "Mayo scissors from Pakistan", body: `Hello Avery,

I saw that you print heavy hoodies for skaters in small runs. We make stainless steel Mayo scissors in Pakistan for theatres and clinics. They are sharp and they last a long time. The price is USD 6 per piece for 50 pieces, and they are ready in 25 days.

Would you like me to send you a pair to see the finish?

Best wishes,
Sam Carter` },
  },
  {
    id: "bad: hoodies for a coffee roaster", good: false,
    email: { step: 1, buyer: roast, buyerType: "coffee shop", product: hoodie, senderName, subject: "Heavyweight hoodies from Pakistan", body: `Hello Pat,

I saw that you roast single-origin coffee beans every week and sell brewing kits. We make a heavyweight cotton hoodie in Pakistan, boxy, with a double-lined hood. It is warm and it keeps its shape. The price is USD 18 per piece for 50 pieces, which is also our minimum.

Would you like me to send you a sample?

Kind regards,
Sam Carter` },
  },
  {
    id: "bad: stiff, old phrases", good: false,
    email: { step: 1, buyer: kerb, buyerType: "clothing brand", product: hoodie, senderName, subject: "Hoodies for your skate prints", body: `Dear Avery,

We are pleased to introduce our company. I saw that you print heavy hoodies for skaters in small runs under your own label. We make a heavyweight cotton hoodie in Pakistan that would suit that kind of printing. The price is USD 18 per piece for 50 pieces. Please do not hesitate to contact us at your earliest convenience.

May we send you a sample?

Yours sincerely,
Sam Carter` },
  },
  {
    id: "bad: a vague subject", good: false,
    email: { step: 1, buyer: kerb, buyerType: "clothing brand", product: hoodie, senderName, subject: "Greetings from Pakistan", body: `Hello Avery,

I saw that you print heavy hoodies for skaters in small runs under your own label. We make a heavyweight cotton hoodie in Pakistan, with a double-lined hood, that would suit that kind of printing. We can sew your label into each one. The price is USD 18 per piece for 50 pieces.

Would you like me to send you a sample so you can test a print on it?

Best wishes,
Sam Carter` },
  },
  {
    id: "bad: a subject that pretends to be an order", good: false,
    email: { step: 1, buyer: pace, buyerType: "sportswear shop", product: socks, senderName, subject: "Your order", body: `Hello Lee,

You sell training tops and shorts to local running clubs, so I thought our cushioned crew socks could go with them. We make them in Pakistan in cotton, and each club can have its own colours. They are USD 3 each for 50 pieces.

Is it worth sending you a pair to try?

Best wishes,
Sam Carter` },
  },
  {
    id: "bad: a question that asks for a lot of work", good: false,
    email: { step: 1, buyer: throttle, buyerType: "motorbike shop", product: suit, senderName, subject: "Leather race suits for your riders", body: `Hello Dana,

As you already stock leather jackets and gloves for road riders, I think some of them may also want a suit for track days. We make a one-piece leather race suit in Pakistan, and we can put your shop's name on it. It costs USD 240 per piece for 50 pieces.

Could you send me your full list of sizes, colours and quantities for the coming season, so that I can work out a plan?

Thank you,
Sam Carter` },
  },
  {
    id: "bad: pushes for a quick answer", good: false,
    email: { step: 1, buyer: workline, buyerType: "uniform shop", product: scrubs, senderName, subject: "Scrub sets for the clinics you dress", body: `Hello,

You supply scrubs and workwear to clinics, kitchens and hotels, and our clinic scrub sets would sit well next to them. We make them in Pakistan. For 50 sets the price is USD 15 per set. Reply today to keep this price, because our production slots are filling up and your competitors are already ordering.

Shall I hold a slot for you?

Kind regards,
Sam Carter` },
  },
];
