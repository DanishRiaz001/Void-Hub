import type { ProductRecord } from "@/lib/ai/product";
import type { RuleInput } from "@/lib/drafts/rules";

/**
 * Emails written after the first rules, in three batches. Each batch was scored once before any change to the rules:
 * batch 1: 6 of 10 on the right side of 7, batch 2: 8 of 10, batch 3: 6 of 8. The rules were then fixed with batches 1 and 2, not 3.
 */
type Later = { batch: 1 | 2 | 3; id: string; good: boolean; email: RuleInput & { buyerType: string | null } };

const product = (name: string, category: ProductRecord["category"], description: string, price: number): ProductRecord => ({
  id: name, name, category, description, fabric: null, sizes: ["S", "M", "L", "XL"], minimum_order: 50, sample_price: null, currency: "USD",
  lead_time_days: 30, certificate_needed: false, certificate_path: "x.pdf", price_tiers: [{ min_quantity: 50, unit_price: price }], is_active: true,
});
const tee = product("Organic cotton T-shirt", "clothing", "Heavy organic cotton tee, 220 gsm, garment dyed.", 7);
const jacket = product("Chef jacket", "uniform", "Double-breasted chef jacket in poly-cotton.", 12);
const gloves = product("Leather riding gloves", "motorbike", "Short leather gloves with knuckle armour.", 20);
const forceps = product("Dental forceps", "medical", "Stainless steel extraction forceps.", 9);
const joggers = product("Fleece joggers", "clothing", "Brushed fleece joggers with a tapered leg.", 9);
const hivis = product("Hi-vis work jacket", "uniform", "Yellow hi-vis jacket with reflective tape.", 16);
const kit = product("Football training kit", "clothing", "Training shirt and shorts in quick-dry polyester.", 11);
const hoodieB = product("Heavyweight hoodie", "clothing", "Boxy cotton fleece hoodie with a double-lined hood.", 18);
const suitKid = product("Leather race suit", "motorbike", "One-piece leather suit for track riding.", 240);
const vetTool = product("Suture scissors", "medical", "Small stainless steel suture scissors.", 5);
const s = "Sam Carter";

export const laterEmails: Later[] = [
  { batch: 1, id: "good: tees for a print shop", good: true, email: { step: 1, senderName: s, product: tee, buyerType: "print shop", buyer: { company: "Inkwell Print Co", person: "Rae Sample", whatTheySell: "Screen printing and embroidery on tees, hoodies and tote bags for bands and small brands." }, subject: "Organic tees for your screen printing", body: `Hi Rae,

I came across Inkwell Print Co and saw that you screen print tees and hoodies for bands and small brands. We make a heavy organic cotton T-shirt in Pakistan, garment dyed, and it takes ink very well. It could be a good base for your band merch. It is USD 7 per piece for 50 pieces.

Would you like a few blanks to test?

Best,
Sam Carter` } },
  { batch: 1, id: "good: chef jackets for a restaurant supplier", good: true, email: { step: 1, senderName: s, product: jacket, buyerType: "uniform shop", buyer: { company: "Brigade Kitchen Supply", person: null, whatTheySell: "Knives, aprons and chef whites for restaurant kitchens." }, subject: "Chef jackets for restaurant kitchens", body: `Hello,

Your shop sells aprons and chef whites to restaurant kitchens, and I think our chef jacket would sit well in that range. We make it in Pakistan from poly-cotton, double-breasted, and we can stitch a restaurant's name on the chest. The price is USD 12 per piece for 50 pieces.

Could I send you one to look at?

Kind regards,
Sam Carter` } },
  { batch: 1, id: "good: gloves follow-up", good: true, email: { step: 2, senderName: s, product: gloves, buyerType: "motorbike shop", buyer: { company: "Apex Moto Gear", person: "Kai Sample", whatTheySell: "Motorcycle jackets, boots and helmets for commuters and weekend riders." }, subject: "Re: Leather riding gloves for your riders", body: `Hi Kai,

I am writing again about our leather riding gloves, in case my first email got lost. Many of your weekend riders buy jackets and boots from you, and gloves often go with them. We make short leather gloves with knuckle armour in Pakistan, at USD 20 per pair for 50 pieces.

Shall I send you a pair?

Thanks,
Sam Carter` } },
  { batch: 1, id: "good: forceps for a dental distributor", good: true, email: { step: 1, senderName: s, product: forceps, buyerType: "medical supplier", buyer: { company: "Molar Dental Trade", person: "Ira Sample", whatTheySell: "Dental instruments, gloves and chairs for dental clinics across the region." }, subject: "Dental forceps made in Pakistan", body: `Hello Ira,

I saw that you supply dental instruments and gloves to clinics across the region. We make stainless steel extraction forceps in Pakistan, and I think they would fit next to the instruments you already sell. They cost USD 9 per piece for 50 pieces and are ready in 30 days.

Would a sample set be helpful?

Kind regards,
Sam Carter` } },
  { batch: 1, id: "good: hand-typed, no greeting line", good: true, email: { step: 1, senderName: s, product: tee, buyerType: "clothing brand", buyer: { company: "Loam Studio", person: "Noor Sample", whatTheySell: "Plant-dyed tees and linen shirts in small batches, sold under their own label." }, subject: "Organic cotton tees for Loam Studio", body: `Noor, hi. I love that you plant-dye your tees in small batches. We make an organic cotton T-shirt in Pakistan, 220 gsm, and it is sold undyed too, so it could work as a base for your own dyeing. We can put your label in the neck. It is USD 7 per piece for 50 pieces.

Would you like me to post one?

Sam Carter` } },
  { batch: 1, id: "bad: chef jackets for a bike shop", good: false, email: { step: 1, senderName: s, product: jacket, buyerType: "bike shop", buyer: { company: "Spoke & Chain", person: "Ash Sample", whatTheySell: "Road bicycles, e-bikes and repairs for city riders." }, subject: "Chef jackets from Pakistan", body: `Hello Ash,

I saw that you sell road bicycles and e-bikes to city riders. We make a double-breasted chef jacket in Pakistan from poly-cotton. It is easy to wash and it keeps its colour. The price is USD 12 per piece for 50 pieces, and we can make them in white or black.

Would you like me to send you one?

Kind regards,
Sam Carter` } },
  { batch: 1, id: "bad: boasting with new words", good: false, email: { step: 1, senderName: s, product: tee, buyerType: "print shop", buyer: { company: "Inkwell Print Co", person: "Rae Sample", whatTheySell: "Screen printing and embroidery on tees, hoodies and tote bags for bands and small brands." }, subject: "Organic tees for your screen printing", body: `Hi Rae,

You screen print tees and hoodies for bands. We are the largest and most trusted T-shirt maker in Pakistan, with state-of-the-art machines and second to none quality. Our tees are simply the best in the market. It is USD 7 per piece for 50 pieces.

Would you like a few blanks to test?

Best,
Sam Carter` } },
  { batch: 1, id: "bad: vague subject, new words", good: false, email: { step: 1, senderName: s, product: forceps, buyerType: "medical supplier", buyer: { company: "Molar Dental Trade", person: "Ira Sample", whatTheySell: "Dental instruments, gloves and chairs for dental clinics across the region." }, subject: "Working together", body: `Hello Ira,

I saw that you supply dental instruments and gloves to clinics across the region. We make stainless steel extraction forceps in Pakistan, and I think they would fit next to the instruments you already sell. They cost USD 9 per piece for 50 pieces and are ready in 30 days.

Would a sample set be helpful?

Kind regards,
Sam Carter` } },
  { batch: 1, id: "bad: no link, only a product sheet", good: false, email: { step: 1, senderName: s, product: gloves, buyerType: "motorbike shop", buyer: { company: "Apex Moto Gear", person: "Kai Sample", whatTheySell: "Motorcycle jackets, boots and helmets for commuters and weekend riders." }, subject: "Leather riding gloves", body: `Hello Kai,

I know you sell motorcycle jackets and boots. Our gloves are short leather gloves. They have knuckle armour. They are made in Pakistan by our team. They come in four sizes. They are USD 20 per pair for 50 pieces. They are black.

Do you want a sample?

Thanks,
Sam Carter` } },
  { batch: 1, id: "bad: asks them to do the work", good: false, email: { step: 1, senderName: s, product: jacket, buyerType: "uniform shop", buyer: { company: "Brigade Kitchen Supply", person: null, whatTheySell: "Knives, aprons and chef whites for restaurant kitchens." }, subject: "Chef jackets for restaurant kitchens", body: `Hello,

Your shop sells aprons and chef whites to restaurant kitchens, and I think our chef jacket would sit well in that range. We make it in Pakistan from poly-cotton, double-breasted. The price is USD 12 per piece for 50 pieces.

What are your requirements for sizes, colours, fabrics and monthly quantities, and which restaurants do you supply?

Kind regards,
Sam Carter` } },

  { batch: 2, id: "good: joggers for an athleisure label", good: true, email: { step: 1, senderName: s, product: joggers, buyerType: "sportswear brand", buyer: { company: "Stillwater Movement", person: "Mo Sample", whatTheySell: "Yoga leggings, soft hoodies and loungewear sold under their own label." }, subject: "Fleece joggers for your loungewear range", body: `Hello Mo,

Your soft hoodies and loungewear look calm and simple. We make brushed fleece joggers with a tapered leg in Pakistan, and they would go well with the hoodies you already sell. We can sew in your own label. The price is USD 9 per piece for 50 pieces.

Would you like a pair to try?

Kind regards,
Sam Carter` } },
  { batch: 2, id: "good: hi-vis for a builders merchant", good: true, email: { step: 1, senderName: s, product: hivis, buyerType: "builders merchant", buyer: { company: "Harlow Build Supplies", person: "Jess Sample", whatTheySell: "Timber, tools and safety wear for local builders." }, subject: "Hi-vis jackets for your safety wear range", body: `Hi Jess,

I saw that you sell timber, tools and safety wear to local builders. We make a yellow hi-vis work jacket with reflective tape in Pakistan, which could sit next to the safety wear on your shelves. We can also print a builder's company name on the back. It costs USD 16 per piece for 50 pieces.

Shall I send one over?

Best wishes,
Sam Carter` } },
  { batch: 2, id: "good: last note to a school sports supplier", good: true, email: { step: 3, senderName: s, product: kit, buyerType: "teamwear supplier", buyer: { company: "Fairfield School Sports", person: null, whatTheySell: "PE kits, team shirts and trophies for schools." }, subject: "Re: Training kits for your schools", body: `Hello,

This is my last email, and I will not write again unless you reply. You supply PE kits and team shirts to schools, so our quick-dry training shirt and shorts may suit your teams. We make them in Pakistan in each school's colours, for USD 11 per set from 50 sets.

Would it help to see a sample set next term?

Kind regards,
Sam Carter` } },
  { batch: 2, id: "good: tees for a museum shop", good: true, email: { step: 1, senderName: s, product: tee, buyerType: "gift shop", buyer: { company: "Harbour Museum Shop", person: "Remy Sample", whatTheySell: "Prints, books and printed tees from our exhibitions." }, subject: "Organic tees for your exhibition prints", body: `Hello Remy,

I noticed that your shop sells printed tees with art from your exhibitions. We make a heavy organic cotton T-shirt in Pakistan that would suit those prints, and it is garment dyed, so the colour stays soft. It is USD 7 per piece for 50 pieces.

May I send you one blank tee to test a print?

Kind regards,
Sam Carter` } },
  { batch: 2, id: "good: quick casual note", good: true, email: { step: 1, senderName: s, product: joggers, buyerType: "boutique", buyer: { company: "Corner Thread", person: "Bo Sample", whatTheySell: "Streetwear from small brands: cargo pants, graphic tees and caps." }, subject: "Joggers to go with your cargo pants", body: `Hey Bo

Just saw your cargo pants and graphic tees from small brands, really nice mix. We make brushed fleece joggers in Pakistan with a tapered leg, and I think they would fit in well next to the cargos. Price is USD 9 per piece for 50 pieces.

Want me to send a pair?

Thanks
Sam Carter` } },
  { batch: 2, id: "bad: hi-vis for a florist", good: false, email: { step: 1, senderName: s, product: hivis, buyerType: "florist", buyer: { company: "Bloom Room", person: "Ana Sample", whatTheySell: "Fresh flowers and plants for weddings and events." }, subject: "Hi-vis work jackets", body: `Hello Ana,

I saw that you arrange fresh flowers and plants for weddings and events. We make a yellow hi-vis work jacket with reflective tape in Pakistan. It is strong and easy to see at night. It costs USD 16 per piece for 50 pieces, and we can make them in four sizes.

Would you like me to send you one?

Kind regards,
Sam Carter` } },
  { batch: 2, id: "bad: boasts with words not on any list", good: false, email: { step: 1, senderName: s, product: joggers, buyerType: "sportswear brand", buyer: { company: "Stillwater Movement", person: "Mo Sample", whatTheySell: "Yoga leggings, soft hoodies and loungewear sold under their own label." }, subject: "Fleece joggers for your loungewear range", body: `Hello Mo,

Our famous factory in Pakistan is known everywhere as the most reliable joggers maker you will ever find. We make brushed fleece joggers that are far superior to anything else, and big names trust us completely. The price is USD 9 per piece for 50 pieces.

Would you like a pair to try?

Kind regards,
Sam Carter` } },
  { batch: 2, id: "bad: a subject that says nothing", good: false, email: { step: 1, senderName: s, product: kit, buyerType: "teamwear supplier", buyer: { company: "Fairfield School Sports", person: null, whatTheySell: "PE kits, team shirts and trophies for schools." }, subject: "Something you might like", body: `Hello,

You supply PE kits and team shirts to schools, so our quick-dry training shirt and shorts may suit your teams. We make them in Pakistan in each school's colours, for USD 11 per set from 50 sets. They wash well and keep their shape.

Would it help to see a sample set?

Kind regards,
Sam Carter` } },
  { batch: 2, id: "bad: a long, open question", good: false, email: { step: 1, senderName: s, product: hivis, buyerType: "builders merchant", buyer: { company: "Harlow Build Supplies", person: "Jess Sample", whatTheySell: "Timber, tools and safety wear for local builders." }, subject: "Hi-vis jackets for your safety wear range", body: `Hi Jess,

I saw that you sell timber, tools and safety wear to local builders. We make a yellow hi-vis work jacket with reflective tape in Pakistan, which could sit next to the safety wear on your shelves. It costs USD 16 per piece for 50 pieces.

Can you tell me everything about how you choose your suppliers, what you pay today, and what you plan to stock next year?

Best wishes,
Sam Carter` } },
  { batch: 2, id: "bad: empty phrases from a writing program", good: false, email: { step: 1, senderName: s, product: tee, buyerType: "gift shop", buyer: { company: "Harbour Museum Shop", person: "Remy Sample", whatTheySell: "Prints, books and printed tees from our exhibitions." }, subject: "Organic tees for your exhibition prints", body: `Hello Remy,

In today's fast-paced retail world, standing out is more important than ever. I noticed that your shop sells printed tees from your exhibitions. We make an organic cotton T-shirt in Pakistan that can elevate your offering and unlock new possibilities. It is USD 7 per piece for 50 pieces.

May I send you one blank tee?

Kind regards,
Sam Carter` } },

  { batch: 3, id: "good: plain owner style, Sir", good: true, email: { step: 1, senderName: s, product: kit, buyerType: "teamwear supplier", buyer: { company: "Northside FC Shop", person: null, whatTheySell: "Home and away shirts, training tops and scarves for Northside FC fans." }, subject: "Training kits for Northside FC", body: `Hello Sir,

I saw that your shop sells home and away shirts and training tops for the club's fans. We make a football training kit in Pakistan, a shirt and shorts in quick-dry polyester, and it could sit next to your training tops. We can use the club colours. The price is USD 11 per set for 50 sets.

Would you like to see one set?

Regards,
Sam Carter` } },
  { batch: 3, id: "good: question in the middle, with a P.S.", good: true, email: { step: 1, senderName: s, product: hoodieB, buyerType: "clothing brand", buyer: { company: "Fog City Knits", person: "Lou Sample", whatTheySell: "Knitwear and heavy hoodies made in small batches for cold coastal towns." }, subject: "Heavy hoodies for Fog City Knits", body: `Hi Lou,

I like that you make heavy hoodies in small batches for cold coastal towns. Would a thick cotton fleece hoodie from Pakistan be useful next to your knitwear? We make one with a double-lined hood, at USD 18 per piece for 50 pieces, and we can add your own label.

Best wishes,
Sam Carter
P.S. A sample can go out this month.` } },
  { batch: 3, id: "good: very short follow-up", good: true, email: { step: 2, senderName: s, product: vetTool, buyerType: "medical supplier", buyer: { company: "PawCare Vet Supply", person: "Rio Sample", whatTheySell: "Surgical tools, bandages and gloves for veterinary clinics." }, subject: "Re: Suture scissors for veterinary clinics", body: `Hello Rio,

Just a short follow-up to my note last week. You supply surgical tools to veterinary clinics, and our small suture scissors would fit well with them. We make them in Pakistan in stainless steel, at USD 5 per piece for 50 pieces.

Is this worth a look?

Kind regards,
Sam Carter` } },
  { batch: 3, id: "good: hoodies for a surf shop", good: true, email: { step: 1, senderName: s, product: hoodieB, buyerType: "surf shop", buyer: { company: "Low Tide Surf", person: "Kit Sample", whatTheySell: "Surfboards, wetsuits and warm hoodies for surfers." }, subject: "Warm hoodies for surfers", body: `Hello Kit,

I saw that you sell warm hoodies for surfers next to your boards and wetsuits. We make a heavy cotton fleece hoodie with a double-lined hood in Pakistan, which suits people coming out of cold water. We can put your shop's name on it. It is USD 18 per piece for 50 pieces.

Shall I send one for you to try?

Thanks,
Sam Carter` } },
  { batch: 3, id: "bad: race suits for a children's shop", good: false, email: { step: 1, senderName: s, product: suitKid, buyerType: "children's clothing shop", buyer: { company: "Little Sprouts", person: "Mel Sample", whatTheySell: "Baby clothes, toddler dresses and soft toys." }, subject: "Leather race suits from Pakistan", body: `Hello Mel,

I saw that you sell baby clothes, toddler dresses and soft toys. We make a one-piece leather race suit in Pakistan for track riding. It is strong and safe, and it comes in four sizes. It costs USD 240 per piece for 50 pieces, and it is ready in 30 days.

Would you like to see a sample?

Kind regards,
Sam Carter` } },
  { batch: 3, id: "bad: an emoji subject", good: false, email: { step: 1, senderName: s, product: hoodieB, buyerType: "surf shop", buyer: { company: "Low Tide Surf", person: "Kit Sample", whatTheySell: "Surfboards, wetsuits and warm hoodies for surfers." }, subject: "🔥 Hoodies for surfers 🔥", body: `Hello Kit,

I saw that you sell warm hoodies for surfers next to your boards and wetsuits. We make a heavy cotton fleece hoodie with a double-lined hood in Pakistan, which suits people coming out of cold water. It is USD 18 per piece for 50 pieces.

Shall I send one for you to try?

Thanks,
Sam Carter` } },
  { batch: 3, id: "bad: too much praise", good: false, email: { step: 1, senderName: s, product: hoodieB, buyerType: "clothing brand", buyer: { company: "Fog City Knits", person: "Lou Sample", whatTheySell: "Knitwear and heavy hoodies made in small batches for cold coastal towns." }, subject: "Heavy hoodies for Fog City Knits", body: `Hi Lou,

I absolutely love your incredible brand and your amazing heavy hoodies, they are truly the most beautiful knitwear I have ever seen. We make a thick cotton fleece hoodie in Pakistan with a double-lined hood, at USD 18 per piece for 50 pieces.

Would a sample be useful?

Best wishes,
Sam Carter` } },
  { batch: 3, id: "bad: all about the factory", good: false, email: { step: 1, senderName: s, product: kit, buyerType: "teamwear supplier", buyer: { company: "Northside FC Shop", person: null, whatTheySell: "Home and away shirts, training tops and scarves for Northside FC fans." }, subject: "Training kits from Pakistan", body: `Hello,

You sell training tops. Our factory in Pakistan makes football training kits. Our factory has its own cutting room. Our factory has its own sewing lines. Our factory checks every piece. Our factory ships all over the world. The price is USD 11 per set for 50 sets.

Would you like a sample set?

Regards,
Sam Carter` } },
];
