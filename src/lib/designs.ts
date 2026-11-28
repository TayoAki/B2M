import factoryOptions from '../../server/catalog/factory-options.json';
import { detailLines } from './trims';
import type { SuitDesign } from './types';

export const FABRICS = [
  { name: 'Navy', color: '#1F2A44' },
  { name: 'Charcoal', color: '#3A3D42' },
  { name: 'Mid grey', color: '#7C8088' },
  { name: 'Black', color: '#17171A' },
  { name: 'Chocolate', color: '#4A342A' },
  { name: 'Olive', color: '#4B4F36' },
  { name: 'Air blue', color: '#6F8AA6' },
  { name: 'Sand', color: '#B9A586' },
];

export const fabricName = (color: string) => FABRICS.find((f) => f.color === color)?.name ?? 'Custom';

export function newDesign(): SuitDesign {
  return {
    id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    name: '',
    color: FABRICS[0].color,
    pattern: 'solid',
    cloth: 'wool',
    closure: 'two',
    lapel: 'notch',
    pockets: 'flap',
    vents: 'side',
    front: 'flat',
    hem: 'plain',
    leg: 'tapered',
    waistband: 'loops',
    vest: false,
    lining: 'full',
    buttons: 'dark',
    monogram: '',
    updatedAt: Date.now(),
  };
}

const L = {
  pattern: { solid: 'Solid', pinstripe: 'Pinstripe', windowpane: 'Windowpane check' },
  cloth: { wool: 'Four-season wool', flannel: 'Flannel', linen: 'Wool-linen blend' },
  closure: { one: 'Single-breasted, 1 button', two: 'Single-breasted, 2 buttons', three: 'Single-breasted, 3 buttons', double: 'Double-breasted, 6 buttons' },
  lapel: { notch: 'Notch lapel', peak: 'Peak lapel', shawl: 'Shawl lapel' },
  pockets: { flap: 'Flap pockets', jetted: 'Jetted pockets', patch: 'Patch pockets' },
  vents: { center: 'Centre vent', side: 'Side vents', none: 'No vent' },
  front: { flat: 'Flat front', single: 'Single pleat', double: 'Double pleat' },
  hem: { plain: 'Plain hem', cuffed: 'Cuffed hem' },
  leg: { slim: 'Slim leg', tapered: 'Tapered leg', straight: 'Straight leg' },
  waistband: { loops: 'Belt loops', adjusters: 'Side adjusters' },
  lining: { full: 'Fully lined', half: 'Half lined', unlined: 'Unlined' },
  buttons: { dark: 'Dark horn buttons', light: 'Light horn buttons', brass: 'Brass buttons' },
} as const;

export function designTitle(d: SuitDesign) {
  if (d.name.trim()) return d.name.trim();
  if (d.fabric) return d.fabric.look === 'suit' ? `${d.fabric.name} suit`.replace(/ suit suit$/, ' suit') : d.fabric.look === 'tuxedo' ? d.fabric.name : `${d.fabric.name} dinner jacket`;
  const cut = d.closure === 'double' ? 'double-breasted' : d.vest ? 'three-piece' : 'suit';
  return `${fabricName(d.color)} ${d.pattern === 'solid' ? '' : L.pattern[d.pattern].toLowerCase() + ' '}${cut}`.replace(/\s+/g, ' ');
}

type FactoryItem = { id: number; name: string; choices: { id: number; name: string }[] };
const ITEMS: Record<string, FactoryItem[]> = Object.fromEntries(
  Object.entries((factoryOptions as unknown as { garments: Record<string, { groups: { items: FactoryItem[] }[] }> }).garments).map(([g, v]) => [g, v.groups.flatMap((x) => x.items)]),
);
const clean = (t: string) => t.replace(/\s+/g, ' ').replace(/Handamade/gi, 'Handmade').replace(/Neapolian/gi, 'Neapolitan').trim();

/** The "All factory options" choices of a design, as "Item: choice" lines per garment. */
export function extraLines(d: SuitDesign, garment: 'jacket' | 'trousers' | 'waistcoat') {
  return Object.entries(d.extras?.[garment] ?? {}).flatMap(([itemId, choiceId]) => {
    const item = ITEMS[garment]?.find((i) => i.id === Number(itemId));
    const choice = item?.choices.find((c) => c.id === choiceId);
    return item && choice ? [`${clean(item.name)}: ${clean(choice.name)}`] : [];
  });
}

/** The spec a tailor or made-to-measure shop needs, grouped the way they ask for it. */
export function designSpec(d: SuitDesign): { group: string; lines: string[] }[] {
  return [
    {
      group: 'Cloth',
      lines: d.fabric
        ? [d.fabric.name, `Factory fabric ${d.fabric.code} (#${d.fabric.id})`, d.fabric.cloth]
        : [`${fabricName(d.color)}, ${L.pattern[d.pattern].toLowerCase()}`, L.cloth[d.cloth]],
    },
    {
      group: 'Jacket',
      lines: (() => {
        const x = detailLines(d);
        return [L.closure[d.closure], L.lapel[d.lapel], x.lapelWidth, L.pockets[d.pockets], x.ticket, L.vents[d.vents], x.buttons, x.sleeve, x.thread, ...extraLines(d, 'jacket')].filter(Boolean);
      })(),
    },
    {
      group: 'Lining',
      lines: d.lining === 'unlined' ? ['Unlined'] : [L.lining[d.lining], detailLines(d).lining],
    },
    { group: 'Trousers', lines: [L.front[d.front], L.leg[d.leg], L.hem[d.hem], L.waistband[d.waistband], ...extraLines(d, 'trousers')] },
    {
      group: 'Extras',
      lines: [d.vest ? ['Matching waistcoat', ...extraLines(d, 'waistcoat')].join(', ') : 'No waistcoat', d.monogram ? `Monogram: ${d.monogram}` : 'No monogram'],
    },
  ];
}
