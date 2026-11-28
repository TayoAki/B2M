# Fabric shortlist and suit photos

**Status:** all 33 photos made (Nov 28, 2026) and in `server/catalog/photos/`, with 400 × 600 versions in `photos/sm/`. These are each fabric's *house look*. Every other jacket look (buttons, lapel, pockets, waistcoat) has its own photo: see [LOOKS.md](LOOKS.md) for the ones still to make, and `server/catalog/looks.json` for which looks each garment allows.

33 fabrics picked from the factory catalog (Matthew A Perry), all in stock with enough cloth for a suit (3.5 m or more): 8 solids, 4 textures, 3 pinstripes, 4 checks, 3 flannels, 4 stretch-and-washable, 4 tuxedo cloths and 3 velvets. See `shortlist-sheet.jpg` for all the swatches, and `server/catalog/fabrics.json` for the data the app reads.

Each fabric needs **one photo**: a 2-piece made in that fabric, all in the same pose, light and background, so the shop looks like one collection.

## How to make each photo in ChatGPT

1. Start **one new chat** for all of them, so every photo matches the first.
2. For each fabric, upload its swatch from `server/catalog/swatches/` (the file name is the number in the table below), then paste the prompt for its type, with the fabric line filled in from the table.
3. Download the image and save it as `server/catalog/photos/<number>.jpg`, the same number as the swatch (e.g. `5189.jpg`).
4. When all are done (or a batch of them), send me the photos and I'll add them to the app.

From the second photo on, start the message with: *"Same mannequin, pose, framing, light and background as the first photo. Only the fabric changes."*

Free ChatGPT has a daily image limit, so this may take a few days. Do the solids and textures first: they're the bestsellers.

## Prompt: suits (fabrics 1–26)

```text
Use the uploaded image as the exact cloth for this suit: match its colour, weave, pattern scale and any stripe or check exactly. Do not invent a different colour or pattern.

Studio catalogue photograph of a tailored two-piece suit on a full-length headless mannequin with arms and legs, so the jacket and trousers are worn, not hung. Full length from collar to shoes, straight-on front view, centred, standing straight, arms relaxed at the sides.

Fabric: [FABRIC LINE FROM THE TABLE]

Jacket: single-breasted, exactly two front buttons, the top one fastened; notch lapels of medium width; a breast pocket with no square; flap hip pockets; natural shoulders; buttons in a dark horn that suits the cloth. Trousers in the same cloth: flat front, tapered leg, plain hem with a slight break on black leather oxford shoes.

Worn with a crisp white shirt and a plain tie in a colour that suits the cloth (dark navy for grey, brown or blue cloth; burgundy for navy cloth; black for black cloth).

Background: one flat, even, warm cream colour (#ECE6DA) filling the whole frame like a paper backdrop, with no floor line, wall, stand or shadow. Soft, even studio light. Sharp focus so the weave of the cloth is visible.

Portrait, 2:3. No person, no face, no skin, no text, no logo, no props.
```

## Prompt: tuxedos (fabrics 27–30)

The same prompt, with these lines in place of the Jacket and shirt lines:

```text
Jacket: single-breasted tuxedo, exactly one front button, fastened; peak lapels faced in satin of the same colour as the cloth; jetted hip pockets with no flaps; covered buttons. Trousers in the same cloth with a satin stripe down the outside of each leg, plain hem, black patent shoes.

Worn with a white tuxedo shirt and a black silk bow tie.
```

## Prompt: velvet dinner jackets (fabrics 31–33)

The same prompt, with these lines in place of the Jacket and shirt lines:

```text
Jacket: velvet dinner jacket in the uploaded cloth, single-breasted, exactly one front button, fastened; shawl lapel faced in black satin; jetted hip pockets with no flaps. Trousers in plain black wool, not velvet, plain hem, black patent shoes.

Worn with a white tuxedo shirt and a black silk bow tie.
```

## The 33 fabrics

| # | Swatch / photo file | Name | Fabric line for the prompt |
|---|---|---|---|
| 1 | 5189 | Navy solid | navy, smooth worsted wool, solid |
| 2 | 5216 | Charcoal solid | charcoal grey, smooth worsted wool, solid |
| 3 | 5208 | Olive solid | olive, smooth worsted wool, solid |
| 4 | 5215 | Light grey solid | light grey, smooth worsted wool, solid |
| 5 | 5185 | Black solid | black, smooth worsted wool, solid |
| 6 | 5207 | Tan solid | tan, smooth worsted wool, solid |
| 7 | 5209 | Brown solid | brown, smooth worsted wool, solid |
| 8 | 5205 | Cream solid | cream, smooth worsted wool, solid |
| 9 | 5256 | Navy texture | navy, wool with a fine woven texture |
| 10 | 5252 | Charcoal texture | charcoal, wool with a fine woven texture |
| 11 | 5254 | Blue texture | bright blue, wool with a fine woven texture |
| 12 | 5249 | Mid grey texture | mid grey, wool with a fine woven texture |
| 13 | 5421 | Charcoal pinstripe | dark charcoal-navy, worsted wool with the fine stripe exactly as in the swatch |
| 14 | 5410 | Mid grey pinstripe | mid grey, worsted wool with the white pinstripe exactly as in the swatch |
| 15 | 5402 | Blue pinstripe | blue, worsted wool with the white pinstripe exactly as in the swatch |
| 16 | 5336 | Charcoal check | charcoal, wool with the tonal check exactly as in the swatch |
| 17 | 5333 | Light grey check | light grey, wool with the check exactly as in the swatch |
| 18 | 5360 | Mid grey check | mid grey, wool with the small check exactly as in the swatch |
| 19 | 5323 | Light blue check | pale blue and white, wool with the glen check exactly as in the swatch |
| 20 | 5131 | Charcoal flannel | charcoal, soft brushed wool flannel with a matte surface |
| 21 | 5130 | Mid grey flannel | mid grey, soft brushed wool flannel with a matte surface |
| 22 | 5136 | Navy flannel | navy, soft brushed wool flannel with a matte surface |
| 23 | 5054 | Navy stretch | navy, smooth stretch wool blend, solid |
| 24 | 5051 | Charcoal stretch | charcoal, smooth stretch wool blend, solid |
| 25 | 5086 | Sage stretch | sage green, smooth stretch wool blend, solid |
| 26 | 5053 | Black stretch | black, smooth stretch wool blend, solid |
| 27 | 2761 | Chocolate tuxedo | dark chocolate brown, fine tuxedo cloth |
| 28 | 2782 | Midnight stripe tuxedo | midnight navy with a faint tonal stripe, fine tuxedo cloth |
| 29 | 2746 | White tuxedo | white, fine tuxedo cloth (white jacket, black trousers) |
| 30 | 2753 | Navy tuxedo | navy, fine tuxedo cloth |
| 31 | 3871 | Black velvet | black, plush cotton velvet with a soft sheen |
| 32 | 3874 | Burgundy velvet | burgundy, plush cotton velvet with a soft sheen |
| 33 | 3873 | Royal blue velvet | royal blue, plush cotton velvet with a soft sheen |

For #29, a white tuxedo jacket is normally worn with black trousers: add *"Black tuxedo trousers, not white."*

## Checking each photo before you save it

- The cloth matches the swatch: same colour, and the same stripe or check size.
- The button count is right: 2 for suits, 1 for tuxedos and velvet.
- No face or head, the cream background is plain, and the shoes are in frame.

If one is off, reply *"The cloth must match the swatch exactly: [what's wrong]. Same everything else."*

## Prices

Custom suit prices live in `server/catalog/pricing.json`, which the app and server share. The current numbers are **estimates**, set from the store's own ready-to-wear prices (2-piece median $895): 2-piece $995, 3-piece $1,195, tuxedo $1,095, velvet dinner suit $1,095; flannel, pinstripe and check cloth +$100; double-breasted +$100; monogram +$25. While `"confirmed": false`, the app shows every price as "Est.". Set the real numbers and `"confirmed": true` to drop that label.

## Option drawings

`server/catalog/options/` has the factory's own drawing of each builder choice (front buttons, lapel, hip pockets, vents, trouser front, waistband), and `server/catalog/options.json` maps each choice to the factory's option ID for ordering.
