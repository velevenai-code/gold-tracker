# Buyer sources

Checked on December 6, 2026. Figures below are copied from the pages linked here. If a page did not state a fact, it is marked unknown or left out of `data/buyers.json`. Payout lines that say “up to” are the buyer’s advertised ceiling, not a promised rate.

`data/buyers.json` is the only copy of the disclosure. The buyers page reads `disclosure.text`, and it adds `disclosure.commission` only when some buyer has `affiliate.link` set. Every `affiliate.link` is null, so the commission sentence is stored and not shown.

## Payout formulas

`payout` is the published rule the comparison uses. A missing percent means that metal is “Quote on receipt.” Estimates use the calculator’s cent-rounded melt (`pure troy ounces × spot`, rounded to the cent, then the percent).

- Midwest Refineries: 95% of pure gold. Their silver rates differ by form (90% sterling and coin, 80% for .800, 92% for .999 bullion), so silver stays a quote rather than one invented percent. https://midwestrefineries.com/gold-buyer-broker/
- Express Gold Cash: up to 90% of refined gold jewelry and up to 98% of gold bullion. Karat and scrap use the jewelry ceiling. The 1 troy oz pure fallback uses the bullion ceiling. No silver percent is published. https://www.expressgoldcash.com/what-we-pay/
- Hoover & Strong: private sellers, assessment minus 10% for gold (20% for silver). The comparison treats that as 90% and 80% of this app’s melt. https://hooverandstrong.com/landing/Refining-For-Private-Individuals
- Specialty Metals: 98% of gold content minus a $200 fee, and only when pure content is at least 5 troy ounces. Smaller lots say “Custom quote (5 oz min).” No matching silver percent is published. https://www.specialtymetals.com/smelting-refining/gold-karat-gold
- Garfield Refining and Accurate Precious Metals: no published percent. Quote on receipt.

## Garfield Refining

- Individual mail-in page: https://www.garfieldrefining.com/industries/individual-sellers/
- FAQ: https://www.garfieldrefining.com/about/faqs/
- BBB: https://www.bbb.org/us/pa/philadelphia/profile/precious-metal-refiners/garfield-refining-co-0241-80001567
- Jeweler referral form: https://www.garfieldrefining.com/industries/jeweler/jeweler-referral-program/
- Crematory referral form: https://www.garfieldrefining.com/industries/crematory/crematory-referral-program/
- Patient recycling program: https://www.garfieldrefining.com/industries/dentists/patient-recycling-program/

BBB lists the business as started January 1, 1892, accredited since December 31, 1966, rating A+. The same profile text said both 134 and 135 years. `yearsInBusiness` is 134, which is 2026 minus 1892. The profile also showed 9 complaints in the last 3 years and 1 in the last 12 months.

The individual-sellers page offers a free prepaid label, says payment is within 1–3 business days, and says a declined offer is returned in processed form if you call or email within three business days. The FAQ says payment within 1–2 business days of receipt, a USPS check can take another 2–5 business days, and a declined appraisal is returned in processed form. No percent of melt is published. The headline says “Fully Insured”; the FAQ says metal at the facility is insured in full. A transit dollar limit is not on the individual page. A separate jeweler page mentions insurance up to $75,000; that figure is not used here because it is not on the individual-sellers page.

Affiliate: direct, not a network. The jeweler form pays $100 on your next shipment when the jeweler or pawnbroker you name refines with them. The crematory form says commissions range from $100 to $1,400 and that the chart comes from an account manager. The patient program sends free envelopes to dental offices and pays the patient; it states no office commission. No cookie length is published. The old URL `https://www.garfieldrefining.com/pages/referral-program/` redirected to the jeweler form on this date, so a 2015 description of a 5% private-seller program was not treated as current.

## Midwest Refineries

- Home: https://midwestrefineries.com/
- Gold payout page: https://midwestrefineries.com/gold-buyer-broker/
- Shipping: https://midwestrefineries.com/shipping-instructions/
- BBB: https://www.bbb.org/us/fl/lakeland/profile/precious-metal-refiners/midwest-refineries-llc-0733-235978657

BBB: A+, accredited since February 23, 2026, file opened January 30, 2026, business started January 1, 1939, 87 years, no complaints in the last 3 years. The gold page says 95% of pure gold content, 100% of the settlement-day spot price, no refining, assay, or treatment fees, and no minimum. Orders of 3 troy ounces or more are melted and assayed. Shipping instructions say you choose the carrier and that insurance is recommended. They do not offer a free kit. A domestic wire is $35 and an international wire is $60. No payout-speed promise and no decline-and-return policy were found.

No affiliate or referral signup was found on midwestrefineries.com. Midwest Precious Metals (`mwpmx.com`) is a different company and is not listed.

## Express Gold Cash

- How it works: https://www.expressgoldcash.com/how-it-works/
- What they pay: https://www.expressgoldcash.com/what-we-pay/
- Affiliate signup: https://www.expressgoldcash.com/affiliate/
- BBB: https://www.bbb.org/us/ny/salamanca/profile/precious-metal-dealers/express-gold-cash-inc-0041-33000215

BBB: A+, accredited since May 29, 2020, 28 years in business, file opened November 23, 1999, 1 complaint in the last 3 years. Their own pages say “after 25 years” and “25+ years.” The what-we-pay page says they pay up to 98% of the value of gold bullion and up to 90% of the refined value of gold jewelry. The how-it-works FAQ says the kit includes automatic insurance up to $5,000 and optional coverage up to $100,000. The same page’s headline says insured up to $100,000. Payment is within 24 hours of accepting. A declined offer is returned free.

Affiliate: direct, on their own software. The public table says $25.00 USD per sale, an initial deposit of $10.00 USD “Just for signing up!”, a $100.00 USD minimum balance, and monthly payment for the previous month. No cookie length, traffic minimum, or tax form is stated. Signup is the form on the affiliate page.

## Accurate Precious Metals

- Sell gold online: https://accuratepmr.com/sell-to-us/sell-gold-online
- Mail-in policy (updated November 12, 2026): https://accuratepmr.com/mail-in-gold-terms-conditions
- Affiliate overview: https://accuratepmr.com/affiliates
- Affiliate application: https://accuratepmr.com/affiliates/apply
- Affiliate terms: https://accuratepmr.com/affiliate-program-terms
- BBB: https://www.bbb.org/us/or/salem/profile/jewelry-buyers/accurate-precious-metals-coins-jewelry-diamonds-1296-22823998

BBB: A+, accredited since January 22, 2014, business started October 1, 2012, 14 years, no complaints in the last 3 years. No payout percent is published. The mail-in policy says the standard limit of liability is $1,000 per order and that this is not shipping insurance. A higher limit up to $100,000 needs digital confirmation before shipping and can include a fee. Marketing pages say “limits up to $100,000.” The sell-gold page says payment is typically 1–3 business days after you accept. You must confirm a return; it is not automatic. Return shipping is free, and their loss responsibility on the return is the lowest offer, capped at $1,000, unless you pay to raise it. The service is not available in every state.

Affiliate: direct. They write “We run the Program ourselves.” Section 6.2 sets a 60-day attribution window from the click to the referral event, unless the written commission schedule says otherwise. Tracking runs only if the visitor allows advertising cookies. Schedule A says the dollar or percent amounts are provided in writing after approval and are not printed in the terms. The public page says plans range from a flat amount per deal to a share of the profit. Applicants must be 18 or older, U.S. residents or U.S. entities, with a U.S. taxpayer identification number. They may ask for identity, sites, audience, and the promotion plan. A tax form goes to their tax-form provider before payment. No minimum traffic number is stated.

## Hoover & Strong

- Private individuals: https://hooverandstrong.com/landing/Refining-For-Private-Individuals
- FAQ: https://www.hooverandstrong.com/links/FAQ-For-Private-Individuals
- Refining brochure dated November 7, 2024: https://cms.hooverandstrong.com/uploads/Refining_Brochure11_7_24_dec48bd198.pdf
- BBB: https://www.bbb.org/us/va/n-chesterfld/profile/metal-finishing/hoover-strong-inc-0603-21013074
- Company policies (volume discount, not an affiliate program): https://hooverandstrong.com/links/Company-Policies

BBB: A+, accredited since November 21, 2008, business started January 1, 1912, 114 years, no complaints in the last 3 years. The FAQ page still says “over 108 years”; the BBB start year is the figure used. The private-individuals page charges 10% for gold, platinum, and palladium scrap and 20% for silver, off their Fair Market Assessment, payable at 100% of the London PM Fix. The trade brochure’s 99% schedule is for business accounts and is not used as the private-seller rate. That brochure says they do not buy scrap from private individuals who live in Virginia.

Shipping is the sender’s choice. A free FedEx 2Day label is limited to $25, excludes silver and karat scrap under 1 ounce, is insured for $15,000, and pays claims at 75% of the customer’s estimated value. They say a check goes out within 48 hours after processing. A specific “decline and we return the unmelted items” policy was not on the private-individuals page. No publisher affiliate program was found. The Hoover Family Advantage page is a purchase-volume discount.

## Specialty Metals Smelters & Refiners

- Estate jewelry: https://www.specialtymetals.com/estate-jewelry
- Individuals: https://www.specialtymetals.com/consumers-buy-sell
- Shipping: https://www.specialtymetals.com/shipping
- FAQ: https://www.specialtymetals.com/faq
- Karat-gold schedule: https://www.specialtymetals.com/smelting-refining/gold-karat-gold
- BBB: https://www.bbb.org/us/ct/fairfield/profile/precious-metal-refiners/specialty-metals-smelters-refiners-llc-0111-14001513

BBB: A+, accredited since November 4, 2013, 46 years in business, 2 complaints in the last 3 years and none in the last 12 months. Their own consumer page says “more than 40 years,” “34 years,” and “over 36 years” in different sentences; the BBB figure is the one stored. The karat schedule, which is also printed on the estate-jewelry page, says 98% of gold content, a $200 processing fee, a 5 troy ounce minimum, and custom quotes for smaller lots. The individual page itself only offers a quote. Shipping is on a carrier you choose, with signature requested, and USPS Registered Mail recommended over $5,000. They do not say they provide insurance or a free kit. The FAQ says karat gold is evaluated in 2–4 business days and that payment is issued when you decide to sell. The estate page says you can have the jewelry returned. No affiliate or referral signup was found on the site.

## Not listed

- APMEX is BBB accredited and A+ rated, and its old-gold kit page publishes a free kit, insurance up to $5,000, and a free return within 10 days. The BBB profile showed 265 complaints in the last 3 years and 139 in the last 12 months, including sell-to-us shipping disputes. That volume is why it is not listed. https://www.bbb.org/us/ok/oklahoma-city/profile/investment-security/american-precious-metals-exchange-0995-7002053
- Alloy Market is BBB accredited and A+ rated, started in 2022, with 7 complaints in the last 3 years and recent negative reviews on the profile. It is not listed. https://www.bbb.org/us/pa/newtown/profile/precious-metal-dealers/alloy-market-inc-0241-236075033

Third-party roundups were not used as figures. No affiliate program was joined.
