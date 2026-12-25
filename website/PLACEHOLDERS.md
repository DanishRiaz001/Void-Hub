# Void Supply website prototype: what is placeholder

Live prototype (private to the owner): https://claude.ai/artifact/AWgHtkB9JCzHseKKHbvUr2
Source: `website/index.html` (one file, no build step).

In the prototype, every dashed blue box is a placeholder. Nothing in it is a real fact about the factory yet.

**The real website** (`site/`, built 25 Dec 2026) uses the same list. Fill the details in
`site/content/site.ts`, then set `ready: true` there. Once VOID HUB is connected, product
facts, photos and certificates come from VOID HUB instead. The real site also has a
**privacy notice** page that a data protection adviser should check before launch. The
"How it connects" page is not part of the real site; that plan is now in `site/README.md`.

## The owner must supply

**Photos and video**
- Product photos for every style (the drawings stand in for them)
- Factory floor photo or a 30-second factory video
- One photo per department: cutting, stitching, print and embroidery, quality, packing
- Team photos and names: owner, production, quality, buyer contact (only if they agree to be shown)

**Order facts**
- Minimum order per style and per colour, for each product line
- Sample time (days), bulk production time (weeks), shipping time
- Sample cost per style, and whether it is taken off the bulk order
- Price guide per product: a "from" price at three order sizes (optional, but buyers trust it)
- Shipping terms (FOB, DDP or both) and payment terms (for example 30% deposit, 70% before shipping)
- Reply time promise (hours, on working days) and working hours in Pakistan time

**Company details**
- Legal company name, registration number, NTN tax number
- Chamber of commerce membership and number
- Factory address and map location, city name
- Year founded, team size, number of machines, pieces a month
- WhatsApp number, email address, video-call booking link

**Certificates (add only what you hold today, with number, expiry date and the issuer's check link)**
- OEKO-TEX Standard 100 (clothing, uniforms, socks)
- amfori BSCI or Sedex audit (all products)
- ISO 9001 (all products)
- Motorbike suits: CE type-examination certificate to EN 17092 from a notified body, armour to EN 1621
- Medical tools: ISO 13485, CE under EU MDR with notified body number; for the US, FDA listing and the Import Alert 76-01 green list (the FDA issues no certificates, so never show an "FDA certificate" or the FDA logo)
- GOTS or GRS only if you sell organic or recycled fabric

**Documents buyers ask for (PDF)**
- Supplier code of conduct, latest social audit summary, cotton origin statement, fabric test reports, company registration papers
- Tech pack template, privacy notice, terms of trade

**Things to confirm are true before launch**
- "Your inspector is welcome" (third-party inspection)
- "Every department under one roof"
- Not-a-fit list (for example tailored suits and bridal wear)
- The AQL level used at final inspection
- The capabilities named on the pages (screen and puff print, sublimation, embroidery, laser marking)
- All product specs on product pages are sample specs: replace with your real fabrics, weights and sizes

## How it connects to VOID HUB later
See the "How the site connects to VOID HUB" page in the prototype footer: products come from the desk's Products table with a "show on website" switch, and every quote request becomes a new lead in the desk.
