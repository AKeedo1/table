const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const versions = require('../versions.cjs');

function fixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'table-versions-'));
  fs.mkdirSync(path.join(root, 'assets', 'dinners'), { recursive: true });
  fs.writeFileSync(path.join(root, 'assets', 'dinners', 'stew-plate-v1.webp'), 'picture-one');
  const recipe = { id: 'stew', checkRevision: 'a', title: 'Stew', steps: ['Simmer 20 min'],
    visual: { hero: { src: 'assets/dinners/stew-plate-v1.webp' } }, tl: { steps: ['Pakuluan'] } };
  fs.writeFileSync(path.join(root, 'dinner-trials.json'), JSON.stringify({ recipes: [recipe] }));
  fs.writeFileSync(path.join(root, 'recipes.json'), JSON.stringify({ recipes: [] }));
  return { root, recipe };
}
const write = (root, recipe) => fs.writeFileSync(path.join(root, 'dinner-trials.json'), JSON.stringify({ recipes: [recipe] }));
const rev = root => versions.current(root)[0].revision;

test('a revision fingerprints what the cook sees, including picture bytes', () => {
  const { root, recipe } = fixture();
  const first = rev(root);
  assert.match(first, /^v-[0-9a-f]{16}$/);
  assert.equal(rev(root), first, 'deterministic');
  write(root, { ...recipe, checkRevision: 'b' });
  assert.equal(rev(root), first, 'tick bookkeeping is not a recipe change');
  write(root, { ...recipe, steps: ['Simmer 25 min'] });
  assert.notEqual(rev(root), first, 'method change');
  write(root, recipe);
  fs.writeFileSync(path.join(root, 'assets', 'dinners', 'stew-plate-v1.webp'), 'picture-two');
  assert.notEqual(rev(root), first, 'picture replaced in place');
});

test('saved versions keep their own text and pictures after a newer version is published', () => {
  const { root, recipe } = fixture();
  versions.snapshot(root);
  const old = rev(root);
  fs.writeFileSync(path.join(root, 'assets', 'dinners', 'stew-plate-v1.webp'), 'picture-two');
  write(root, { ...recipe, steps: ['Simmer 25 min'] });
  versions.snapshot(root);
  const saved = JSON.parse(fs.readFileSync(path.join(root, 'versions', 'recipes', 'stew', old + '.json'), 'utf8'));
  assert.deepEqual(saved.steps, ['Simmer 20 min']);
  assert.equal(saved.revision, old);
  assert.equal(saved.checkRevision, undefined);
  assert.equal(fs.readFileSync(path.join(root, saved.visual.hero.src), 'utf8'), 'picture-one');
  assert.equal(JSON.parse(fs.readFileSync(path.join(root, 'versions', 'index.json'), 'utf8')).recipes.stew, rev(root));
});

test('a saved version can never be rewritten', () => {
  const { root } = fixture();
  versions.snapshot(root);
  const file = path.join(root, 'versions', 'recipes', 'stew', rev(root) + '.json');
  fs.writeFileSync(file, '{"tampered":true}');
  assert.throws(() => versions.snapshot(root), /Refusing to change saved version/);
});

test('publishing is blocked until Abdulla approves the exact current version', () => {
  const { root, recipe } = fixture();
  versions.snapshot(root);
  assert.match(versions.check(root).join('\n'), /not approved by Abdulla/);
  const [record] = versions.approve(root, ['stew'], 'chat 2026-12-05');
  assert.equal(record.revision, rev(root));
  assert.equal(record.approved_by, 'Abdulla');
  assert.deepEqual(versions.check(root), []);
  // A later edit needs its own approval; the earlier approval does not carry over.
  write(root, { ...recipe, title: 'Better stew' });
  versions.snapshot(root);
  assert.match(versions.check(root).join('\n'), /stew: version v-[0-9a-f]{16} \("Better stew"\) is not approved/);
  assert.equal(versions.approve(root, ['stew'], 'chat').length, 1);
  assert.equal(versions.approve(root, ['stew'], 'chat').length, 0, 'approval is recorded once');
  assert.deepEqual(versions.check(root), []);
});

test('an edit without a fresh snapshot is caught before publishing', () => {
  const { root, recipe } = fixture();
  versions.snapshot(root);
  versions.approve(root, ['stew'], 'chat');
  write(root, { ...recipe, steps: ['Simmer 30 min'] });
  const problems = versions.check(root).join('\n');
  assert.match(problems, /index is stale/);
  assert.match(problems, /is not saved/);
});

test('the published catalogue is fully saved and approved', () => {
  assert.deepEqual(versions.check(path.join(__dirname, '..')), []);
});
