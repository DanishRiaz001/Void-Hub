import type { ProductRecord } from "@/lib/ai/product";
import type { RuleInput } from "@/lib/drafts/rules";

type Sample = { id: string; good: boolean; email: RuleInput & { buyerType: string | null } };

const product = (name: string, category: ProductRecord["category"], description: string, price: number): ProductRecord => ({
  id: name, name, category, description, fabric: null, sizes: ["S", "M", "L", "XL"], minimum_order: 50, sample_price: null, currency: "USD",
  lead_time_days: 25, certificate_needed: false, certificate_path: category === "motorbike" ? "made-up.pdf" : null, is_active: true,
  price_tiers: [{ min_quantity: 50, unit_price: price }],
});
const hoodie = product("Heavyweight hoodie", "clothing", "Boxy cotton fleece hoodie with a double-lined hood.", 18);
const tracksuit = product("Cotton tracksuit", "clothing", "Matching zip top and joggers in brushed cotton.", 26);
const suit = product("Leather race suit", "motorbike", "One-piece leather suit for track riding.", 240);
const scrubs = product("Clinic scrub set", "uniform", "Scrub top and trousers for clinic staff.", 15);

const senderName = "Sam Carter";
const kerb = { company: "Kerb Skate Goods", person: "Avery Sample", whatTheySell: "Heavy hoodies and beanies for skaters, printed in small runs under their own label." };
const mesa = { company: "Mesa Track Club", person: null, whatTheySell: "Running singlets and warm-up tracksuits for amateur athletics clubs." };
const ridge = { company: "Ridgeline Moto", person: "Jo Sample", whatTheySell: "Riding gear and leather jackets for track days, with their own fitting room." };
const alder = { company: "Alder Dental Supply", person: "Robin Sample", whatTheySell: "Uniforms, masks and small tools for dental practices." };
const candle = { company: "Willow Candle Studio", person: "Kim Sample", whatTheySell: "Hand-poured soy candles and ceramic holders." };

export const sampleEmails: Sample[] = [
  {
    id: "good: skate hoodies, first message", good: true,
    email: { step: 1, buyer: kerb, buyerType: "clothing brand", product: hoodie, senderName, subject: "Blank hoodies for Kerb Skate Goods", body: `Hello Avery,

I saw that you print heavy hoodies for skaters in small runs under your own label. We make a heavyweight cotton hoodie in Pakistan, with a double-lined hood, that would suit that kind of printing. We can sew your label into each one. The price is USD 18 per piece for 50 pieces, which is also our minimum.

Would you like me to send you a sample so you can test a print on it?

Best wishes,
Sam Carter` },
  },
  {
    id: "good: tracksuits for clubs, no person known", good: true,
    email: { step: 1, buyer: mesa, buyerType: "sportswear shop", product: tracksuit, senderName, subject: "Warm-up tracksuits for your clubs", body: `Hello Mesa Track Club,

Your website shows warm-up tracksuits for amateur athletics clubs. That is close to what we do: we sew matching zip tops and joggers in brushed cotton at our workshop in Pakistan. Each club could have its own colours and badge. For 50 sets the price is USD 26 per set, and they are ready in 25 days.

Shall I send photos of a finished set?

Kind regards,
Sam Carter` },
  },
  {
    id: "good: race suits", good: true,
    email: { step: 1, buyer: ridge, buyerType: "motorbike shop", product: suit, senderName, subject: "Leather race suits for track days", body: `Hi Jo,

You sell leather jackets for track days and have your own fitting room, so I think your riders may also ask for a full suit. We make a one-piece leather race suit in Pakistan and can put your shop's name on it. It costs USD 240 per piece for 50 pieces.

I know that fit matters most with a suit. Would you like to try one sample in your fitting room first?

Thank you,
Sam Carter` },
  },
  {
    id: "good: scrubs for a dental supplier", good: true,
    email: { step: 1, buyer: alder, buyerType: "medical supplier", product: scrubs, senderName, subject: "Scrub sets for dental practices", body: `Hello Robin,

I noticed that you supply uniforms to dental practices as well as masks and small tools. We make clinic scrub sets in Pakistan that could sit next to the uniforms you already sell. We can match a colour and add the name of a practice. For 50 sets the price is USD 15 per set.

Do you choose new uniform suppliers yourself, or should I write to someone else?

Kind regards,
Sam Carter` },
  },
  {
    id: "good: follow-up on day 3", good: true,
    email: { step: 2, buyer: kerb, buyerType: "clothing brand", product: hoodie, senderName, subject: "Re: Blank hoodies for Kerb Skate Goods", body: `Hello Avery,

I wrote to you last week about blank hoodies for your skate prints. I know that small runs keep you busy, so here it is in short: we make a heavyweight cotton hoodie in Pakistan and sew in your own label. The price is USD 18 per piece for 50 pieces.

Is this something you would like to see as a sample?

Best wishes,
Sam Carter` },
  },
  {
    id: "good: last follow-up on day 7", good: true,
    email: { step: 3, buyer: mesa, buyerType: "sportswear shop", product: tracksuit, senderName, subject: "Re: Warm-up tracksuits for your clubs", body: `Hello Mesa team,

This is my last note about tracksuits for the athletics clubs you supply, and I will not write again unless you reply. We make zip tops and joggers in Pakistan, in each club's own colours, for USD 26 per set from 50 sets. If the season is already covered, that is fine.

Should I keep your clubs in mind for next season instead?

Kind regards,
Sam Carter` },
  },
  {
    id: "bad: generic, fits anybody", good: false,
    email: { step: 1, buyer: kerb, buyerType: "clothing brand", product: hoodie, senderName, subject: "Clothing from our factory", body: `Hello,

I came across your business and I like what you do. We are a clothing maker in Pakistan and we make many kinds of clothes for companies all over the world. We care about our work and we would be happy to work with a company like yours. Our team can help you with everything that you need, from the first idea to the last stitch.

Would you like to know more about us?

Kind regards,
Sam Carter` },
  },
  {
    id: "bad: wrong person and company", good: false,
    email: { step: 1, buyer: ridge, buyerType: "motorbike shop", product: suit, senderName, subject: "Leather race suits for Falcon Riders", body: `Hi Marco,

I saw that Falcon Riders sells leather jackets for track days, so I think your riders may also ask for a full suit. We make a one-piece leather race suit in Pakistan and can put your shop's name on it. It costs USD 240 per piece for 50 pieces.

Would you like to try one sample first?

Thank you,
Sam Carter` },
  },
  {
    id: "bad: pushy and boasting", good: false,
    email: { step: 1, buyer: mesa, buyerType: "sportswear shop", product: tracksuit, senderName, subject: "Tracksuits for your clubs", body: `Hello Mesa Track Club,

We are the leading manufacturer of world-class tracksuits in Pakistan! Your clubs deserve the best quality and nobody makes better tracksuits than us! You need to order now, because our production is filling up and your competitors have already chosen us. Reply immediately with your quantity and we will boost your sales to the next level!

When will you place your first order for 50 sets?

Kind regards,
Sam Carter` },
  },
  {
    id: "bad: spam subject", good: false,
    email: { step: 1, buyer: alder, buyerType: "medical supplier", product: scrubs, senderName, subject: "RE: AMAZING DEAL - BEST PRICE GUARANTEED!!!", body: `Hello Robin,

I noticed that you supply uniforms to dental practices as well as masks and small tools. We make clinic scrub sets in Pakistan that could sit next to the uniforms you already sell. We can match a colour and add the name of a practice. For 50 sets the price is USD 15 per set.

Do you choose new uniform suppliers yourself, or should I write to someone else?

Kind regards,
Sam Carter` },
  },
  {
    id: "bad: no question", good: false,
    email: { step: 1, buyer: kerb, buyerType: "clothing brand", product: hoodie, senderName, subject: "Blank hoodies for Kerb Skate Goods", body: `Hello Avery,

I saw that you print heavy hoodies for skaters in small runs under your own label. We make a heavyweight cotton hoodie in Pakistan, with a double-lined hood, that would suit that kind of printing. We can sew your label into each one. The price is USD 18 per piece for 50 pieces, which is also our minimum. I hope that this is useful and I look forward to hearing from you.

Best wishes,
Sam Carter` },
  },
  {
    id: "bad: the product does not fit", good: false,
    email: { step: 1, buyer: candle, buyerType: "gift shop", product: suit, senderName, subject: "Leather race suits for your studio", body: `Hello Kim,

I saw on your website that you make hand-poured soy candles and ceramic holders. We make a one-piece leather race suit for track riding in Pakistan, and we can put your own label on it. It costs USD 240 per piece for 50 pieces, and it is ready in 25 days. The leather is strong and it comes in four sizes.

Would you like me to send you a sample of the suit?

Kind regards,
Sam Carter` },
  },
];
