// Writes catalog/LOOKS.md: every jacket look in every shortlist fabric that has no photo yet,
// most-picked first, with the edit prompt for each look and the file name to save it as.
//   node scripts/looks-todo.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
process.env.STATE_FILE ||= path.join(root, '.no-state', 'state.json'); // read-only use; nothing is written there
const { looksFor, editPrompt, parseLook, RULES } = await import('../server/looks.mjs');
const fabrics = JSON.parse(fs.readFileSync(path.join(root, 'server/catalog/fabrics.json'), 'utf8')).fabrics;

const NAMES = {
  closure: { one: '1 button', two: '2 button', three: '3 button', double: 'Double-breasted' },
  lapel: { notch: 'notch', peak: 'peak', shawl: 'shawl' },
  pockets: { flap: 'flap pockets', jetted: 'jetted pockets', patch: 'patch pockets' },
};
const describe = (key) => {
  const l = parseLook(key);
  return `${NAMES.closure[l.closure]}, ${NAMES.lapel[l.lapel]} lapel, ${NAMES.pockets[l.pockets]}${l.vest ? ', with waistcoat' : ''}`;
};

// One prompt code per garment and look, e.g. S3.
const codes = new Map();
const prompts = [];
for (const [garment, letter] of [['suit', 'S'], ['tuxedo', 'T'], ['dinner', 'D']]) {
  looksFor(garment).slice(1).forEach((key, i) => {
    const code = `${letter}${i + 1}`;
    codes.set(`${garment}/${key}`, code);
    prompts.push({ code, garment, key, text: editPrompt(garment, key) });
  });
}

const exists = (f, key) => fs.existsSync(path.join(root, 'server/catalog/looks', f.id, `${key}.jpg`));

// Rank across fabrics: each look's position in its garment's list, so every fabric gets its
// most likely looks before any fabric gets its rarer ones.
const rows = [];
for (const f of fabrics) {
  looksFor(f.look).slice(1).forEach((key, i) => {
    if (!exists(f, key)) rows.push({ rank: i, f, key, code: codes.get(`${f.look}/${key}`) });
  });
}
rows.sort((a, b) => a.rank - b.rank || fabrics.indexOf(a.f) - fabrics.indexOf(b.f));

const total = fabrics.reduce((n, f) => n + looksFor(f.look).length - 1, 0);
const out = [];
out.push('# Jacket looks still to photograph', '');
out.push(`${total - rows.length} of ${total} looks have a photo made by hand. The rest are made automatically the first time a customer picks them, once the OpenRouter key is on the server; making them here instead is free and lets you check each one.`, '');
out.push('## How', '');
out.push('1. In ChatGPT, upload the **base photo**: the fabric\'s house photo from `server/catalog/photos/` (the number in the table).');
out.push('2. Paste the prompt for the row\'s **prompt code** (below the table).');
out.push('3. Check it: same cloth, mannequin, light and background; right button count; right lapel and pockets.');
out.push('4. Save it under **save as**. Create the fabric\'s folder if it isn\'t there yet. Then send me the files (a zip is fine), or commit them.');
out.push('', 'Work from the top: the first rows are the looks most customers will pick, across all fabrics.', '');
out.push('| # | Fabric | Base photo | Look | Prompt | Save as |', '|---|---|---|---|---|---|');
rows.forEach((r, i) => out.push(`| ${i + 1} | ${r.f.name} | ${r.f.id}.jpg | ${describe(r.key)} | ${r.code} | \`server/catalog/looks/${r.f.id}/${r.key}.jpg\` |`));
out.push('', '## Prompts', '');
for (const p of prompts) {
  out.push(`### ${p.code}: ${p.garment === 'dinner' ? 'velvet dinner jacket' : p.garment}, ${describe(p.key)}`, '', '```text', p.text, '```', '');
}
out.push(`House looks (already done, they're the fabric photos): suit ${RULES.looks.suit.house}, tuxedo ${RULES.looks.tuxedo.house}, velvet ${RULES.looks.dinner.house}.`);
fs.writeFileSync(path.join(root, 'catalog/LOOKS.md'), out.join('\n') + '\n');
console.log(`catalog/LOOKS.md: ${rows.length} looks to make (${total} in all), ${prompts.length} prompts`);
