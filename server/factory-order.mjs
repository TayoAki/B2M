// Turns a customer's design and measurements into the factory's order (add_order_mx).
// Everything the factory has a field for goes in that field, by its id; anything it doesn't
// (leg shape, a prominent seat, the scan's tailor notes) goes into the order's notes, so the
// pattern maker still sees it. Nothing here sends the order: see placeOrder().
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fabricById } from './catalog.mjs';

const CATALOG = path.join(path.dirname(fileURLToPath(import.meta.url)), 'catalog');
const read = (f) => JSON.parse(fs.readFileSync(path.join(CATALOG, f), 'utf8'));
const OPTIONS = read('options.json');
const TRIMS = read('trims.json');
const ALL = (() => {
  try {
    return read('factory-options.json');
  } catch {
    return null;
  }
})();

// Factory values (getBasicData, getProduct, getSizeDisplay, getBody).
const CM = 1;
const KG = 3;
const PRODUCT = { two: 3, three: 7 };
const PART = {
  jacket: { part: 1, style: 7 },
  trousers: { part: 2, style: 23 },
  waistcoat: { part: 5, style: 20 },
};
const FIT = { slim: 3, regular: 5, relaxed: 6 }; // Slim fit, Standard, Relaxed fit
const CLASSIC_LENGTH = 2;
/** The factory's "Brand label" item; empty on our account until the Nyoni label is registered. */
const BRAND_LABEL_ITEM = 1733;
const POINTS = {
  jacket: { backLength: 1116, shoulders: 1110, chest: 1106, waist: 1107, hips: 1108, sleeve: [1111, 1112], neck: 1105 },
  trousers: { outseam: [1152, 1153], waist: 1150, hips: 1151 },
  waistcoat: { vestLength: 1185, chest: 1178, waist: 1179, neck: 1177 },
};
const POSTURE = {
  stance: { forward: [10, 16], backward: [10, 13] },
  shoulders: { sloped: [[1289, 2302], [1290, 2308]], square: [[1289, 2305], [1290, 2311]] },
  stomach: { slight: [12, 25], prominent: [12, 3073] },
  head: { forward: [16, 37] },
};

const r1 = (n) => Math.round(Number(n) * 10) / 10;

/** Pattern lengths, measured when the scan read them, otherwise estimated (same rule as the app). */
export function lengths(profile) {
  const h = Number(profile.heightCm);
  const inseam = Number(profile.measurements?.inseam) || 0.45 * h;
  const back = Number(profile.lengths?.backLength) || 0.44 * h;
  return {
    backLength: r1(back),
    outseam: r1(Number(profile.lengths?.outseam) || inseam + 0.155 * h),
    // A waistcoat ends at the waist band, about three quarters of the jacket's back length.
    vestLength: r1(back * 0.77),
    measured: !!(profile.lengths?.backLength && profile.lengths?.outseam),
  };
}

const opt = (group, value) => OPTIONS[group]?.[value]?.factory;

/** The order for one design. Returns { order, notes, problems }; problems block sending. */
/** Link to the label artwork (server/catalog/label/nyoni.jpg) that the factory can open. */
function labelLink() {
  const base = process.env.PUBLIC_URL || (process.env.RAILWAY_PUBLIC_DOMAIN ? `https://${process.env.RAILWAY_PUBLIC_DOMAIN}` : '');
  return base ? `${base.replace(/\/$/, '')}/v1/catalog/image?f=label/nyoni.jpg` : null;
}

export function buildOrder({ design: d, profile, customer, eventDate }) {
  const labelUrl = labelLink();
  const problems = [];
  const notes = [];
  const m = profile?.measurements;
  if (!m) problems.push('No measurements.');
  if (profile?.source !== 'scan' && profile?.source !== 'manual') problems.push('Measurements are only an estimate from height and weight; a scan or tape measurements are needed.');
  const fabric = d?.fabric?.id && fabricById(d.fabric.id);
  if (!fabric) problems.push('The design has no factory fabric.');
  if (fabric && !fabric.available) problems.push(`${fabric.name} is out of stock at the factory.`);
  if (problems.length) return { order: null, notes, problems };

  const L = lengths(profile);
  if (!L.measured) notes.push(`Jacket back length ${L.backLength} cm and outseam ${L.outseam} cm are estimated from height; please confirm.`);
  const x = {
    buttonId: d.buttonId ?? (d.fabric.look === 'suit' ? '2720' : '14146'),
    liningId: d.liningId ?? (d.fabric.look === 'suit' ? '4369' : '4370'),
    threadId: d.threadId ?? '1455',
    lapelWidth: d.lapelWidth ?? 'classic',
    ticket: d.ticket ?? 'none',
    sleeveButtons: d.sleeveButtons ?? 'four',
    cuffs: d.cuffs ?? 'working',
    kissing: d.kissing ?? true,
  };

  // Body measurements on the factory's points, in cm.
  const size = (id, v) => ({ sizeDisplayID: id, clothingSize: r1(v), netSize: r1(v), systemSize: 0 });
  const points = (part, values) =>
    Object.entries(POINTS[part]).flatMap(([k, id]) => (values[k] == null ? [] : (Array.isArray(id) ? id : [id]).map((i) => size(i, values[k]))));

  // Posture corrections the factory knows.
  const special = [];
  const pz = profile.posture || {};
  for (const [k, map] of Object.entries(POSTURE)) {
    const hit = map[pz[k]];
    if (!hit) continue;
    for (const [bodyValue, optionValue] of Array.isArray(hit[0]) ? hit : [hit]) special.push({ bodyValue, optionValue });
  }
  if (pz.seat === 'prominent') notes.push('Fuller seat: allow a little more room over the seat.');

  // Style choices by factory id: the main ones from the builder, then anything chosen under
  // "All factory options", which replaces a main one for the same item.
  const jacketOpts = new Map();
  const put = (map, f, cOptionID = 0) => f && map.set(f.sDesignID, { id: f.sDesignID, optionID: f.optionID, cOptionID });
  put(jacketOpts, opt('closure', d.closure));
  put(jacketOpts, opt('lapel', d.lapel));
  put(jacketOpts, opt('lapelwidth', x.lapelWidth));
  put(jacketOpts, opt('pockets', d.pockets));
  put(jacketOpts, opt('ticket', x.ticket));
  put(jacketOpts, opt('vents', d.vents));
  put(jacketOpts, opt('sleeve', x.sleeveButtons));
  put(jacketOpts, opt('cuffs', x.cuffs));
  put(jacketOpts, opt('kissing', x.kissing ? 'yes' : 'no'));
  const thread = TRIMS.threads.find((t) => t.id === x.threadId);
  if (thread && thread.id !== '1455') jacketOpts.set(1100, { id: 1100, optionID: 1229, cOptionID: Number(thread.id) });
  const trouserOpts = new Map();
  put(trouserOpts, opt('front', d.front));
  put(trouserOpts, opt('waistband', d.waistband));
  const vestOpts = new Map();
  for (const [garment, map] of [['jacket', jacketOpts], ['trousers', trouserOpts], ['waistcoat', vestOpts]]) {
    for (const [sd, optionID] of Object.entries(d.extras?.[garment] || {})) {
      if (allowedExtra(garment, Number(sd), Number(optionID))) map.set(Number(sd), { id: Number(sd), optionID: Number(optionID), cOptionID: 0 });
    }
  }
  if (d.leg && d.leg !== 'tapered') notes.push(`Trouser leg: ${d.leg}.`);
  if (d.hem === 'cuffed' && !d.extras?.trousers?.[1267]) trouserOpts.set(1267, { id: 1267, optionID: findChoice('trousers', 1267, /cuff 3\.8/i) ?? 0, cOptionID: 0 });

  const materials = [
    { typeValue: 1, materialValue: Number(fabric.id) },
    ...(d.lining === 'unlined' ? [] : [{ typeValue: 2, materialValue: Number(x.liningId) }]),
    { typeValue: 3, materialValue: Number(x.buttonId) },
  ];
  if (d.lining === 'half') notes.push('Half lined jacket.');
  if (d.lining === 'unlined') notes.push('Unlined jacket.');

  const monograms = d.monogram?.trim()
    ? [{ typeID: 1, optionID: Number(d.monogramPosition ?? 1214), colorID: Number(d.monogramColor ?? 1210), fontID: Number(d.monogramFont ?? 1658), content: d.monogram.trim().slice(0, 12), img: [], imgID: 0, remark: '', standardID: 8397, bodyImg: [] }]
    : [];

  // Brand label. The factory registers a label on our account and gives it an id; an order
  // names it by that id (tradeMark). Until FACTORY_BRAND_MARK_ID is set, every order carries
  // a written instruction with a link to the artwork instead, so nothing ships unbranded.
  const markId = Number(process.env.FACTORY_BRAND_MARK_ID) || 0;
  const tradeMark = markId ? [{ id: Number(process.env.FACTORY_BRAND_LABEL_ITEM) || BRAND_LABEL_ITEM, markID: markId }] : [];
  const labelNote = markId
    ? null
    : `Brand label: Nyoni woven label, white script "Nyoni" on black, inside the jacket.${labelUrl ? ` Artwork: ${labelUrl}` : ''}`;
  if (!markId) notes.push('Nyoni brand label not registered with the factory yet: sent as a written instruction.');

  const tailorNotes = (profile.observations || []).slice(0, 3);
  const requirement = [
    ...(notes.length || tailorNotes.length ? [{ typeValue: 1, requirements: [...notes, ...tailorNotes].join(' ').slice(0, 900) }] : []),
    ...(labelNote ? [{ typeValue: 2, requirements: labelNote }] : []),
    { typeValue: 3, requirements: `Nyoni Couture app order. Fit: ${profile.fit}. ${profile.source === 'scan' ? 'Measured by photo scan' : 'Measurements entered by customer'}; confirmed by a Nyoni tailor.` },
  ];

  const detail = (part, values, options, extra = {}) => ({
    typeValue: 1,
    parProductValue: PART[part].part,
    styleNumberValue: PART[part].style,
    sizeUnitValue: CM,
    sizeDesignValue: CLASSIC_LENGTH,
    sizeStyleValue: FIT[profile.fit] ?? FIT.regular,
    isSystem: 1,
    banValue: 0,
    setNumberValue: 0,
    sizeInfos: points(part, values),
    materials,
    specialBodyList: part === 'trousers' ? [] : special,
    monograms: part === 'jacket' ? monograms : [],
    ...(part === 'jacket' && tradeMark.length ? { tradeMark } : {}),
    styleMaps: [],
    bodyPictureAndShapes: [],
    requirement,
    kgMaterials: [],
    orderOptions: [...options.values()],
    ordersMaterials: [],
    ...extra,
  });

  const productDetails = [
    detail('jacket', { ...m, backLength: L.backLength }, jacketOpts),
    detail('trousers', { waist: m.waist, hips: m.hips, outseam: L.outseam }, trouserOpts),
    ...(d.vest ? [detail('waistcoat', { chest: m.chest, waist: m.waist, neck: m.neck, vestLength: L.vestLength }, vestOpts)] : []),
  ];

  const order = {
    clName: String(customer || 'Nyoni Couture customer').slice(0, 60),
    height: r1(profile.heightCm),
    heightUnit: CM,
    weight: r1(profile.weightKg),
    weightUnit: KG,
    ...(eventDate ? { eventDate } : {}),
    orderDetail: { fittingValue: 1, rushValue: 1, groupValue: 1, productValue: d.vest ? PRODUCT.three : PRODUCT.two, styleValue: 1, productDetails },
  };
  return { order, notes, problems };
}

function garmentItems(garment) {
  return ALL?.garments?.[garment]?.groups.flatMap((g) => g.items) ?? [];
}
function allowedExtra(garment, sDesignID, optionID) {
  const item = garmentItems(garment).find((i) => i.id === sDesignID);
  return !!item?.choices.some((c) => c.id === optionID);
}
function findChoice(garment, sDesignID, re) {
  return garmentItems(garment).find((i) => i.id === sDesignID)?.choices.find((c) => re.test(c.name))?.id ?? null;
}
