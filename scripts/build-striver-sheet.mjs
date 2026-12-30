// Builds src/data/striver-a2z.json from takeuforward.org's public Striver's A2Z sheet page.
// Run manually (node scripts/build-striver-sheet.mjs); the extension itself never makes this request.
import { writeFileSync } from 'node:fs';

const PAGE = 'https://takeuforward.org/prep-hub/strivers-a2z-dsa-sheet';
const html = await (await fetch(PAGE, { headers: { 'user-agent': 'Mozilla/5.0' } })).text();
const chunks = [...html.matchAll(/self\.__next_f\.push\(\[1,"(.*?)"\]\)<\/script>/gs)].map((m) => JSON.parse(`"${m[1]}"`));
const text = chunks.join('');
const start = text.indexOf('"sheet_syllabus":') + '"sheet_syllabus":'.length;

// Find the end of the JSON object that starts at `start`.
let depth = 0;
let end = start;
for (let i = start; i < text.length; i++) {
  const c = text[i];
  if (c === '"') {
    i++;
    while (text[i] !== '"') {
      if (text[i] === String.fromCharCode(92)) i++;
      i++;
    }
  } else if (c === '{' || c === '[') depth++;
  else if (c === '}' || c === ']') {
    depth--;
    if (depth === 0) {
      end = i + 1;
      break;
    }
  }
}
const { fields, rows, roots } = JSON.parse(text.slice(start, end));

// Values may point at another row's cell ("$3d:...:rows:52:18") to share repeated data.
const res = (v) => {
  if (typeof v === 'string' && v.startsWith('$') && v.includes(':rows:')) {
    const [a, b] = v.split(':rows:')[1].split(':').map(Number);
    return rows[a][b];
  }
  return v;
};
const toObj = (row) => {
  const o = {};
  fields[row[0]].forEach((name, i) => (o[name] = res(row[i + 1])));
  return o;
};

const out = [];
const walk = (idx, path) => {
  const r = toObj(rows[idx]);
  if (r.type === 'category') {
    for (const c of r.children ?? []) walk(c, [...path, r.label.trim()]);
  } else if (r.type === 'item' && r.layoutType === 'practice') {
    out.push({
      step: path[0],
      group: path.slice(1).join(' > '),
      title: r.label.trim(),
      slug: r.slug,
      leetcode: r.leetcode_link ?? null,
      level: r.difficulty ?? null,
      tags: (r.topic_tags ?? []).map((t) => t.name),
    });
  }
};
for (const root of roots) walk(root, []);
writeFileSync(new URL('../src/data/striver-a2z.json', import.meta.url), JSON.stringify(out));
console.log(`${out.length} problems`);
