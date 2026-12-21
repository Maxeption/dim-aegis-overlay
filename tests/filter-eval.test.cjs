const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('../node_modules/typescript');

const cache = new Map();
const srcRoot = path.resolve(__dirname, '../src');

const mocks = {
  '../i18n': {
    t: (key) => key,
  },
  '../hash-translator': {
    getEnglishWeaponNameFromHash: () => null,
    getEnglishPerkNameFromHash: () => null,
  },
};

function load(filePath) {
  const resolved = filePath.endsWith('.ts') ? filePath : filePath + '.ts';
  if (cache.has(resolved)) return cache.get(resolved);
  const output = ts.transpileModule(fs.readFileSync(resolved, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const mod = { exports: {} };
  cache.set(resolved, mod.exports);
  const req = (spec) => {
    if (Object.prototype.hasOwnProperty.call(mocks, spec)) return mocks[spec];
    if (spec.startsWith('.')) return load(path.resolve(path.dirname(resolved), spec));
    return require(spec);
  };
  new Function('require', 'module', 'exports', output)(req, mod, mod.exports);
  return mod.exports;
}

const { matchesAegisFilter, getAegisFilterLabel } = load(path.join(srcRoot, 'content/filter-eval.ts'));

const baseCtx = {
  aegisMode: 'pve',
  aegisBadgeActivityMode: 'follow',
  chaseList: { 'apex predator': { name: 'Apex Predator' } },
  sheetDb: { weapons: { 'apex predator': { source: 'Last Wish' } } },
  sheetDbPvE: { weapons: { 'apex predator': { source: 'Last Wish' } } },
  sheetDbPvP: { weapons: { 'apex predator': { source: 'Vow of the Disciple' } } },
};

const weaponPayload = {
  name: 'Apex Predator',
  result: {
    grade: 'BS+',
    isPerfect5of5: true,
    isOmniRoll: true,
    upgradeAvailable: true,
  },
  sheetWeapon: { tier: 'B', source: 'Last Wish' },
  isBestInClass: true,
  shoppingItem: { priority: 'high' },
  shoppingAlt: { primaryName: 'Hezen Vengeance' },
};

assert.equal(matchesAegisFilter('5/5', weaponPayload, baseCtx), true);
assert.equal(matchesAegisFilter('omni', weaponPayload, baseCtx), true);
assert.equal(matchesAegisFilter('upgrade', weaponPayload, baseCtx), true);
assert.equal(matchesAegisFilter('god', weaponPayload, baseCtx), true);
assert.equal(matchesAegisFilter('bis', weaponPayload, baseCtx), true);
assert.equal(matchesAegisFilter('chase', weaponPayload, baseCtx), true);
assert.equal(matchesAegisFilter('w:b', weaponPayload, baseCtx), true);
assert.equal(matchesAegisFilter('w:s', weaponPayload, baseCtx), false);
assert.equal(matchesAegisFilter('p:>=s', weaponPayload, baseCtx), true);
assert.equal(matchesAegisFilter('p:>=b', weaponPayload, baseCtx), true);
assert.equal(matchesAegisFilter('s:wish', weaponPayload, baseCtx), true);
assert.equal(matchesAegisFilter('s:vow', weaponPayload, baseCtx), false);
assert.equal(matchesAegisFilter('shopping', weaponPayload, baseCtx), true);
assert.equal(matchesAegisFilter('shopping:high', weaponPayload, baseCtx), true);
assert.equal(matchesAegisFilter('shopping:ready', weaponPayload, baseCtx), true);
assert.equal(matchesAegisFilter('shopping:farm', weaponPayload, baseCtx), false);
assert.equal(matchesAegisFilter('shopping:alt', weaponPayload, baseCtx), true);
assert.equal(matchesAegisFilter('bs+', weaponPayload, baseCtx), true);

// Armor filters
const armorPayload = {
  name: 'Techsec Plate',
  result: { grade: 'S/A' },
};
assert.equal(matchesAegisFilter('a:2p:s', armorPayload, baseCtx), true);
assert.equal(matchesAegisFilter('a:4p:>=a', armorPayload, baseCtx), true);
assert.equal(matchesAegisFilter('a:4p:s', armorPayload, baseCtx), false);
assert.equal(matchesAegisFilter('a:s/a', armorPayload, baseCtx), true);
assert.equal(matchesAegisFilter('a:2p:s', weaponPayload, baseCtx), false);

// Both mode + activity override
const dualPayload = {
  name: 'Apex Predator',
  result: { grade: 'BS+ | CA', pveGrade: 'BS+', pvpGrade: 'CA' },
  pveResult: { isPerfect5of5: true, isOmniRoll: false, upgradeAvailable: false },
  pvpResult: { isPerfect5of5: false, isOmniRoll: true, upgradeAvailable: true },
  sheetWeaponPvE: { tier: 'B', source: 'Last Wish' },
  sheetWeaponPvP: { tier: 'C', source: 'Vow of the Disciple' },
};
const bothFollow = { ...baseCtx, aegisMode: 'both', aegisBadgeActivityMode: 'follow' };
const bothPve = { ...baseCtx, aegisMode: 'both', aegisBadgeActivityMode: 'pve' };
const bothPvp = { ...baseCtx, aegisMode: 'both', aegisBadgeActivityMode: 'pvp' };

assert.equal(matchesAegisFilter('pve:>=s', dualPayload, bothFollow), true);
assert.equal(matchesAegisFilter('pvp:a', dualPayload, bothFollow), true);
assert.equal(matchesAegisFilter('god', dualPayload, bothFollow), true);
assert.equal(matchesAegisFilter('god', dualPayload, bothPve), true);
assert.equal(matchesAegisFilter('god', dualPayload, bothPvp), false);
assert.equal(matchesAegisFilter('5/5', dualPayload, bothPve), true);
assert.equal(matchesAegisFilter('5/5', dualPayload, bothPvp), false);
assert.equal(matchesAegisFilter('omni', dualPayload, bothPvp), true);
assert.equal(matchesAegisFilter('s:vow', dualPayload, bothPvp), true);

// Labels
assert.equal(getAegisFilterLabel('god'), 'godRolls');
assert.equal(getAegisFilterLabel('s:vow'), 'Source: vow');
assert.equal(getAegisFilterLabel('p:>=b'), 'Perk >= B');
assert.equal(getAegisFilterLabel('w:s'), 'Weapon = S');
assert.equal(getAegisFilterLabel('a:2p:s'), 'Armor 2pc = S');
assert.equal(getAegisFilterLabel('a:4p:<=a'), 'Armor 4pc <= A');

console.log('Passed: aegis: filter matching, armor rules, both-mode overrides, and filter labels.');
