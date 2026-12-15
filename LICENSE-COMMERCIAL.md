# Commercial Licence — space-earth / solar-system engine

**Version 1.0 — draft, 2026-12-15. Not yet reviewed by counsel.**
This document is the licence that replaces the AGPL for a paying Licensee. The public
repository stays under AGPL-3.0; nothing here changes the free tier.

Author / Licensor: Matthew Carter, operating as M. Carter Lab (North Carolina, USA)
Contact: mcarterlab@gmail.com

---

## 1. Definitions

- **Software** — the source and build of the true-scale solar-system engine at
  `github.com/mcarterlab/solar-system`, including its ephemeris solvers, belt datasets,
  shaders, HUD and flight code, as delivered to the Licensee.
- **Deliverables** — the specific files listed in the Order (Section 8), including the
  baked texture sets and the compiled ephemeris/belt data.
- **Licensed Product** — the single product, service or deployment named in the Order.
- **Third-Party Components** — the assets and datasets listed in Schedule A, which keep
  their own licences and are not owned by the Licensor.

## 2. Grant

Subject to payment of the fees in the Order, the Licensor grants the Licensee a
**perpetual, worldwide, non-exclusive, non-transferable** licence to:

1. use, reproduce and modify the Software;
2. embed the Software in the Licensed Product and distribute the Licensed Product in
   **object code only**, without the source-disclosure obligations of the AGPL;
3. operate the Software as part of a hosted or network service without publishing that
   service's modifications;
4. deploy the Software on hardware the Licensee sells, rents or operates (kiosk, exhibit,
   installation), including at third-party premises;
5. sublicense the rights in (1)–(4) to contractors and integrators working on the
   Licensee's behalf, who are bound by equivalent terms and to whom the Licensee remains
   responsible.

This grant is the Licensee's substitute for the AGPL for the Licensed Product only. It
does not license the Software for any other product.

## 3. What is delivered

Per the Order — any of:

- the engine source and its build tooling;
- the baked planet/moon/cloud texture sets (2K, 4K, 8K as ordered);
- the compiled belt data: the 189 meshed bodies on JPL Horizons elements, and the
  133,481-body approximate sprite table with its baker;
- the VSOP87A planetary ephemeris and its validity window (1800–2200);
- the weather pipeline with the GIBS-only commercial build (`--build commercial`).

## 4. Third-Party Components (Schedule A)

The grant in Section 2 covers the Licensor's own code only. The following keep their own
terms, and the Licensee must comply with them:

| Component | Source | Licence | What the Licensee must do |
|---|---|---|---|
| Planet, moon, cloud texture maps | Solar System Scope | CC BY 4.0 | Keep attribution visible in the Licensed Product's credits |
| Moon mosaics | NASA / JPL / USGS | public domain | none |
| Milky Way surface brightness | NASA Goddard Deep Star Maps 2020 | public domain | none |
| Asteroid shape models | DAMIT | CC BY 4.0 | Keep attribution |
| Star positions (`hyg_v41_starfield.js`) | HYG database, AstroNexus | **CC BY-SA 4.0** | See 4.1 |
| Geostationary weather (GOES-E/W, GIBS) | NASA GIBS | public domain | none |
| Meteosat / EUMETSAT imagery | EUMETSAT | **non-commercial only** | Must not be included in a commercial build — see 4.2 |

### 4.1 HYG star catalogue

CC BY-SA 4.0 does not reach into the Licensee's product. ShareAlike attaches to the
starfield file itself and to adaptations of it: that file stays under CC BY-SA 4.0 and
keeps its attribution. Bundling it unmodified as a separate file inside a closed product
is permitted, and the Licensee's own code stays theirs.

If the Licensee modifies the star data, the modified data file — not the product — must
be released under CC BY-SA 4.0. If the Licensee will not ship a share-alike file at all,
the starfield can be replaced: a clean-room procedural field is supplied on request, at
no extra licence fee.

### 4.2 EUMETSAT

Meteosat imagery is non-commercial. The commercial weather build (`--build commercial`)
drops it and serves GOES-E/W via GIBS only, covering the Americas, the Atlantic and the
east Pacific. The Licensee may not re-enable the Meteosat path in a commercial product.
Where full global weather is required, the Licensor will quote a licensed EUMETSAT route
separately.

## 5. Restrictions

The Licensee may not:

1. redistribute, resell or sublicense the Software **as a general-purpose 3D solar-system
   engine, SDK or component library** to third parties — the licence buys a product, not a
   competing engine;
2. remove or alter the attribution and licence notices required by Schedule A;
3. use the Licensor's name or marks to endorse the Licensed Product without written
   permission;
4. publish the Software's source, except where Schedule A requires it.

## 6. Attribution

The Licensed Product must carry a credits screen or page containing the Schedule A
attributions. The Licensor's authorship may be credited as "solar-system engine by
M. Carter Lab" — optional, not required.

## 7. Accuracy — what is and is not promised

The Software is a visualisation, not a navigation or mission-planning tool.

- **Planets** — VSOP87A, accurate over 1800–2200.
- **189 meshed belt bodies** — JPL Horizons elements; fine tier 15-day sampling to 2046
  (~100–150 km), coarse tier 90-day sampling to 2200 (6,500–15,000 km worst case).
- **133,481 point-sprite belt bodies** — a two-body approximation with Jupiter ignored.
  Measured drift: 26,888 km in 2027, 433,331 km in 2028, ~13 million km by 2050. This
  layer is decorative. Any exhibit that displays it must label it approximate, or switch
  it off.
- No warranty of fitness for navigation, spacecraft operations, surveying or any use where
  positional error has consequences.

## 8. Fees, Order and payment

Each engagement is an Order (a signed copy of this page plus the tier table below).
Unless the Order says otherwise:

- 50% on signature, 50% on delivery;
- net 30, by bank transfer, check or card (card adds 3%);
- prices in USD, exclusive of taxes. The Licensee pays applicable sales/use tax or
  supplies a valid exemption certificate.
- Invoices are issued by the Licensor as a sole proprietorship; a W-9 is supplied on
  request.

### Licence tiers

| Tier | Scope | Price |
|---|---|---|
| Studio / commercial product | One closed-source product, worldwide, perpetual | $5,000 – $25,000 one-time |
| Museum / kiosk deployment | Licence + content setup + kiosk (guest) mode + first-year support | $3,000 – $10,000 one-time + 15–20%/yr thereafter |
| Education / institution | One institution, teaching and display use | $500 – $3,000 one-time |
| Hosted live-weather service | Fresh GOES composite delivered per deployment | $50 – $500 / month |
| Data licence | Belt dataset + bakers for research use, no product rights | $500 – $5,000 one-time |

Modular by design: a museum can buy the base licence, add kiosk mode, and add the live
weather feed as three priced blocks instead of negotiating one lump.

## 9. Support

Included with the Museum/kiosk and Studio tiers: 12 months of defect fixes and engine
updates. Support covers bugs in the delivered Software on the platform it was delivered
for. It does not cover the Licensee's own modifications, their hardware, their network, or
third-party browser/platform changes — those are quoted per incident after the included
year. Response target: 2 business days.

## 10. Term and termination

- The licence for a delivered version is perpetual; it survives termination of support.
- Either party may terminate for material breach uncured 30 days after written notice. On
  termination for the Licensee's breach, the Licensee stops distributing the Licensed
  Product; copies already in the field may be maintained but not extended.
- The Licensor may terminate immediately if the Licensee breaches Section 4 or 5.

## 11. Warranty and liability

The Software is provided **as is**. The Licensor warrants only that it has the right to
grant this licence and that the delivered files are the files described in the Order.
Except as stated, all warranties, express or implied, including merchantability and
fitness for a particular purpose, are excluded.

The Licensor's total liability under an Order is capped at the fees paid under that Order.
Neither party is liable for indirect, incidental or consequential loss, or lost profit.
Nothing here limits liability that cannot be limited by law.

The Licensor will defend the Licensee against a third-party claim that the Licensor's own
code infringes copyright, and will indemnify resulting damages, provided the Licensee
notifies promptly and allows the Licensor to control the defence. This indemnity does not
extend to Schedule A components or to the Licensee's modifications.

## 12. Governing law

North Carolina, USA. Venue: the state or federal courts sitting in North Carolina.

## 12a. Entire agreement

This document plus the signed Order is the whole agreement and supersedes prior
discussions. Changes must be written and signed by both parties.

---

## Order (to be completed per engagement)

    Licensee legal name:      ______________________________________
    Entity type / state:      ______________________________________
    Licensed Product:         ______________________________________
    Tier:                     ______________________________________
    Deliverables:             ______________________________________
    Fee:                      USD ______________   Terms: __________
    Support:                  ______________________________________
    Governing contact:        ______________________________________

    Licensor: Matthew Carter, M. Carter Lab        Date: __________
                                 Signature: ______________________

    Licensee:                                      Date: __________
                                 Signature: ______________________
                                 Name / title: ___________________

---

## Note on the contact address

The contact on this document and in the README is a Gmail address that matches the
domain name. It is deliberate and temporary: a mailbox on `mcarterlab.com` replaces it
when there is a buyer worth a domain address. Nothing in this document depends on which
address carries it — only that it reaches the Licensor.

## Note on counsel

This is a drafted template written to be fair to both sides and short enough that a buyer's
counsel can read it in ten minutes. It is not legal advice. Before signing anything above
$5,000, have a business attorney read it once — a one-hour review is cheap against a
clause that fails in year three.
