#!/usr/bin/env node
/* Keeps every published Table recipe version, with its pictures, and records Abdulla's approvals.

   node versions.cjs status              which recipes have an unapproved current version
   node versions.cjs approve <id> [...]  record Abdulla's approval of each recipe's current version
   node versions.cjs snapshot            save current versions + pictures, refresh versions/index.json
   node versions.cjs check               fail unless every current version is saved and approved

   A revision is a fingerprint of everything the cook sees: text, both languages and the bytes
   of every picture. Saved versions and their pictures are never overwritten or deleted. */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const SOURCES = ['dinner-trials.json', 'recipes.json'];
// Internal bookkeeping that the cook never sees.
const IGNORED_KEYS = new Set(['checkRevision']);

function canonical(value) {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (value && typeof value === 'object')
    return '{' + Object.keys(value).sort().map(k => JSON.stringify(k) + ':' + canonical(value[k])).join(',') + '}';
  return JSON.stringify(value);
}
const sha256 = data => crypto.createHash('sha256').update(data).digest('hex');

function loadRecipes(root) {
  return SOURCES.flatMap(file => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8')).recipes);
}

// Replace every picture path with a content-addressed copy so a later replacement can't change old versions.
function freeze(root, recipe, media) {
  const visit = value => {
    if (Array.isArray(value)) return value.map(visit);
    if (value && typeof value === 'object')
      return Object.fromEntries(Object.entries(value).filter(([k]) => !IGNORED_KEYS.has(k)).map(([k, v]) => [k, visit(v)]));
    if (typeof value === 'string' && /^assets\/[^?#]+\.(webp|png|jpe?g|svg)$/i.test(value)) {
      const file = path.join(root, value);
      if (!fs.existsSync(file)) throw new Error(`${recipe.id}: missing picture ${value}`);
      const bytes = fs.readFileSync(file);
      const frozen = `versions/media/${sha256(bytes).slice(0, 24)}${path.extname(value).toLowerCase()}`;
      media.set(frozen, bytes);
      return frozen;
    }
    return value;
  };
  return visit(recipe);
}

function current(root) {
  const seen = new Set();
  return loadRecipes(root).map(recipe => {
    if (!recipe.id || seen.has(recipe.id)) throw new Error(`Duplicate or missing recipe id: ${recipe.id}`);
    seen.add(recipe.id);
    const media = new Map();
    const snapshot = freeze(root, recipe, media);
    const revision = 'v-' + sha256(canonical(snapshot)).slice(0, 16);
    return { id: recipe.id, title: recipe.title, revision, snapshot: { ...snapshot, revision }, media };
  });
}

const approvalsFile = root => path.join(root, 'versions', 'approvals.json');
function approvals(root) {
  try { return JSON.parse(fs.readFileSync(approvalsFile(root), 'utf8')); }
  catch (error) { if (error.code === 'ENOENT') return []; throw error; }
}
const isApproved = (list, id, revision) => list.some(a => a.recipe_id === id && a.revision === revision);

function writeOnce(file, data) {
  if (fs.existsSync(file)) {
    if (!fs.readFileSync(file).equals(Buffer.from(data))) throw new Error(`Refusing to change saved version ${file}`);
    return false;
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, data);
  return true;
}

function snapshot(root) {
  const entries = current(root);
  let written = 0;
  for (const entry of entries) {
    for (const [rel, bytes] of entry.media) written += writeOnce(path.join(root, rel), bytes);
    const body = JSON.stringify(entry.snapshot, null, 1) + '\n';
    written += writeOnce(path.join(root, 'versions', 'recipes', entry.id, entry.revision + '.json'), body);
  }
  const index = { recipes: Object.fromEntries(entries.map(e => [e.id, e.revision])) };
  fs.writeFileSync(path.join(root, 'versions', 'index.json'), JSON.stringify(index, null, 1) + '\n');
  return { entries, written };
}

function check(root) {
  const problems = [];
  const list = approvals(root);
  let index = {};
  try { index = JSON.parse(fs.readFileSync(path.join(root, 'versions', 'index.json'), 'utf8')).recipes || {}; }
  catch { problems.push('versions/index.json is missing; run: node versions.cjs snapshot'); }
  const entries = current(root);
  for (const e of entries) {
    if (index[e.id] !== e.revision) problems.push(`${e.id}: index is stale; run: node versions.cjs snapshot`);
    const file = path.join(root, 'versions', 'recipes', e.id, e.revision + '.json');
    if (!fs.existsSync(file)) problems.push(`${e.id}: version ${e.revision} is not saved`);
    for (const rel of e.media.keys()) if (!fs.existsSync(path.join(root, rel))) problems.push(`${e.id}: picture ${rel} is not saved`);
    if (!isApproved(list, e.id, e.revision)) problems.push(`${e.id}: version ${e.revision} ("${e.title}") is not approved by Abdulla`);
  }
  for (const id of Object.keys(index)) if (!entries.some(e => e.id === id)) problems.push(`${id}: listed in index but no longer published`);
  return problems;
}

function approve(root, ids, basis) {
  const entries = current(root);
  const list = approvals(root);
  const now = new Date().toISOString();
  const added = [];
  for (const id of ids) {
    const e = entries.find(x => x.id === id);
    if (!e) throw new Error(`Unknown recipe id: ${id}`);
    if (isApproved(list, e.id, e.revision)) continue;
    const record = { recipe_id: e.id, revision: e.revision, approved_by: 'Abdulla', approved_at: now, basis };
    list.push(record);
    added.push(record);
  }
  fs.mkdirSync(path.dirname(approvalsFile(root)), { recursive: true });
  fs.writeFileSync(approvalsFile(root), JSON.stringify(list, null, 1) + '\n');
  return added;
}

function main(argv, root = __dirname) {
  const [command, ...rest] = argv;
  if (command === 'snapshot') {
    const { entries, written } = snapshot(root);
    const pending = entries.filter(e => !isApproved(approvals(root), e.id, e.revision));
    console.log(`${entries.length} recipes saved (${written} new files).`);
    if (pending.length) console.log('Awaiting approval:\n' + pending.map(e => `  ${e.id}  ${e.revision}  ${e.title}`).join('\n'));
  } else if (command === 'status') {
    const list = approvals(root);
    const pending = current(root).filter(e => !isApproved(list, e.id, e.revision));
    console.log(pending.length ? pending.map(e => `${e.id}  ${e.revision}  ${e.title}`).join('\n') : 'Every current version is approved.');
  } else if (command === 'approve') {
    // --basis records how approval was given, e.g. "chat 2026-12-05" or "published-before-versioning".
    const i = rest.indexOf('--basis');
    const basis = i >= 0 ? rest[i + 1] : 'conversation';
    const ids = rest.filter((_, j) => i < 0 || (j !== i && j !== i + 1));
    if (!ids.length || !basis) throw new Error('Usage: node versions.cjs approve <recipe-id> [...] [--basis TEXT]');
    const added = approve(root, ids, basis);
    console.log(added.length ? added.map(a => `Approved ${a.recipe_id} ${a.revision}`).join('\n') : 'Already approved.');
  } else if (command === 'check') {
    const problems = check(root);
    if (problems.length) { console.error(problems.join('\n')); process.exitCode = 1; }
    else console.log('Every published recipe version is saved and approved.');
  } else {
    console.error('Usage: node versions.cjs status|approve|snapshot|check');
    process.exitCode = 2;
  }
}

module.exports = { canonical, current, snapshot, check, approve, approvals };
if (require.main === module) {
  try { main(process.argv.slice(2)); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
