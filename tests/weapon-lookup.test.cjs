const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('../node_modules/typescript');

const cache = new Map();
const srcRoot = path.resolve(__dirname, '../src');

const mocks = {
  '../i18n': {
    t: (key, params) => {
      if (key === 'upgradeAdvice') return `Upgrade with ${params.perks} for ${params.grade}`;
      return key;
    },
  },
  '../hash-translator': {
    getEnglishWeaponNameFromHash: () => null,
    getEnglishPerkNameFromHash: () => null,
    getLocalizedPerkName: (name) => name,
    getLocalizedStatName: (name) => name,
    getPerkHashFromEnglish: () => null,
    getPerkIcon: () => '',
  },
  '../tooltip': {
    getRecommendedMasterworks: (w) => (w.mw && w.mw !== '-' ? w.mw.split('/').map(s => s.trim()) : []),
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
    if (spec.startsWith('.')) {
      return load(path.resolve(path.dirname(resolved), spec));
    }
    return require(spec);
  };
  new Function('require', 'module', 'exports', output)(req, mod, mod.exports);
  return mod.exports;
}

const { findAegisArmorSet } = load(path.join(srcRoot, 'content/armor-matching.ts'));
const { findAegisWeapon, findWeaponCategory, findSuperiors } = load(path.join(srcRoot, 'content/weapon-lookup.ts'));
const { formatRollDisplayGrade, compareGrades } = load(path.join(srcRoot, 'content/grade-format.ts'));
const { scoreSheetWeapon } = load(path.join(srcRoot, 'content/sheet-scoring.ts'));
const { defaultGradeSettings } = load(path.join(srcRoot, 'grading.ts'));

function makeWeapon(overrides) {
  return {
    name: 'Test Weapon',
    tier: 'S',
    rank: '1',
    energy: 'Solar',
    frame: 'Adaptive',
    barrel: 'Arrowhead Brake',
    mag: 'Appended Mag',
    perk1: 'Rewind Rounds',
    perk2: 'Bait and Switch',
    origin: 'Souldrinker',
    notes: '',
    source: 'Raid',
    ...overrides,
  };
}

// 1. findAegisWeapon variant disambiguation
{
  const brave = makeWeapon({ name: 'Forbearance (BRAVE)', versionTag: 'brave', origin: 'Indomitability', perk1: 'Demolitionist', perk2: 'Chain Reaction' });
  const legacy = makeWeapon({ name: 'Forbearance', origin: 'Souldrinker', perk1: 'Ambitious Assassin', perk2: 'Chain Reaction' });
  const pantheon = makeWeapon({ name: 'Succession (Pantheon)', versionTag: 'pantheon', origin: 'Elliptical Orbit', perk1: 'Reconstruction', perk2: 'Recombination' });
  const rotn = makeWeapon({ name: 'No Survivors (RotN)', versionTag: 'rotn', origin: 'Gravity Well', perk1: 'Heal Clip', perk2: 'Incandescent' });
  const rotnAlt = makeWeapon({ name: 'No Survivors', origin: 'Nadir Focus', perk1: 'Demolitionist', perk2: 'Incandescent' });
  const succLegacy = makeWeapon({ name: 'Succession', origin: 'Bray Inheritance', perk1: 'Reconstruction', perk2: 'Vorpal Weapon' });
  const fuzzyOnly = makeWeapon({ name: 'Apex Predator (Adept)', origin: 'Wild Card' });

  const db = {
    weapons: {
      'forbearance (brave)': brave,
      forbearance: legacy,
      'succession (pantheon)': pantheon,
      succession: succLegacy,
      'no survivors (rotn)': rotn,
      'no survivors': rotnAlt,
      'apex predator (adept)': fuzzyOnly,
    },
    variants: {
      forbearance: [legacy, brave],
      succession: [succLegacy, pantheon],
      'no survivors': [rotnAlt, rotn],
    },
    categories: {
      Rockets: [fuzzyOnly],
    },
  };

  assert.equal(findAegisWeapon('Forbearance', { 1: { name: 'Indomitability', icon: '' } }, [1], '', undefined, db), brave);
  assert.equal(findAegisWeapon('Forbearance', { 1: { name: 'Souldrinker', icon: '' } }, [1], '', undefined, db), legacy);
  assert.equal(findAegisWeapon('Succession', { 1: { name: 'Elliptical Orbit', icon: '' } }, [1], '', undefined, db), pantheon);
  assert.equal(findAegisWeapon('Succession', { 1: { name: 'Bray Inheritance', icon: '' } }, [1], '', undefined, db), succLegacy);
  assert.equal(findAegisWeapon('No Survivors', { 1: { name: 'Gravity Well', icon: '' } }, [1], '', undefined, db), rotn);
  // Universal origin trait match
  assert.equal(findAegisWeapon('No Survivors', { 1: { name: 'Nadir Focus', icon: '' } }, [1], '', undefined, db), rotnAlt);
  // Perk overlap score fallback
  assert.equal(findAegisWeapon('Forbearance', { 1: { name: 'Demolitionist', icon: '' } }, [1], '', undefined, db), brave);
  assert.equal(findAegisWeapon('Forbearance', { 1: { name: 'Ambitious Assassin', icon: '' } }, [1], '', undefined, db), legacy);
  // Fuzzy fallback
  assert.equal(findAegisWeapon('Apex Predator', {}, [], '', undefined, db), fuzzyOnly);

  assert.equal(findWeaponCategory('Apex Predator (Adept)', undefined, db), 'Rockets');
  const sups = findSuperiors('Rockets', 'Solar', 'Adaptive Frame', db, { sheetDb: db });
  assert.equal(sups.byBoth, fuzzyOnly);
}

// 2. findAegisArmorSet direct + raid/dungeon fallbacks
{
  const armorDb = {
    'techsec': { setName: 'Techsec', piece2Rating: 'S', piece4Rating: 'A' },
    "atheon's memory": { setName: "Atheon's Memory", piece2Rating: 'A', piece4Rating: 'B' },
    "crota's memory": { setName: "Crota's Memory", piece2Rating: 'A', piece4Rating: 'A' },
    "oryx's memory": { setName: "Oryx's Memory", piece2Rating: 'B', piece4Rating: 'C' },
    'kentarch 3': { setName: 'Kentarch 3', piece2Rating: 'B', piece4Rating: 'B' },
    "nezarec's nightmare": { setName: "Nezarec's Nightmare", piece2Rating: 'A', piece4Rating: 'S' },
    'tm custom': { setName: 'TM Custom', piece2Rating: 'C', piece4Rating: 'C' },
    'iron panoply': { setName: 'Iron Panoply', piece2Rating: 'B', piece4Rating: 'A' },
    'yearning echo': { setName: 'Yearning Echo', piece2Rating: 'A', piece4Rating: 'A' },
  };
  const ctx = {
    mode: 'pve',
    armorSource: 'lowco',
    sheetDb: { armor: armorDb },
    sheetDbPvE: { armor: armorDb },
    sheetDbPvP: null,
  };
  assert.equal(findAegisArmorSet('Techsec Plate', ctx), armorDb['techsec']);
  assert.equal(findAegisArmorSet("Kabr's Brazen Grips", ctx), armorDb["atheon's memory"]);
  assert.equal(findAegisArmorSet("Deathsinger's Gaze", ctx), armorDb["crota's memory"]);
  assert.equal(findAegisArmorSet("War Numen's Crown", ctx), armorDb["oryx's memory"]);
  assert.equal(findAegisArmorSet('Boots of Ascendancy', ctx), armorDb['kentarch 3']);
  assert.equal(findAegisArmorSet('Mask of Detestation', ctx), armorDb["nezarec's nightmare"]);
  assert.equal(findAegisArmorSet('TM-Cogburn Custom Plate', ctx), armorDb['tm custom']);
  assert.equal(findAegisArmorSet('Iron Companion Helm', ctx), armorDb['iron panoply']);
  assert.equal(findAegisArmorSet('Descending Echo Mask', ctx), armorDb['yearning echo']);
  assert.equal(findAegisArmorSet('Random Blue Armor', ctx), null);
}

// 3. formatRollDisplayGrade
{
  assert.deepEqual(
    formatRollDisplayGrade({ activeGrade: 'B', potentialGrade: 'S+', gradeDisplayMode: 'equipped', twoTier: false }),
    { displayGrade: 'B', displayRollGrade: 'B', hasHigherPotential: true }
  );
  assert.deepEqual(
    formatRollDisplayGrade({ activeGrade: 'B', potentialGrade: 'S+', gradeDisplayMode: 'dual', twoTier: false }),
    { displayGrade: 'B➔S+', displayRollGrade: 'B➔S+', hasHigherPotential: true }
  );
  assert.deepEqual(
    formatRollDisplayGrade({ activeGrade: 'B', potentialGrade: 'S+', gradeDisplayMode: 'potential', twoTier: true, archetypeTier: 'A' }),
    { displayGrade: 'AS+', displayRollGrade: 'S+', hasHigherPotential: true }
  );
  assert.deepEqual(
    formatRollDisplayGrade({ activeGrade: 'S', potentialGrade: 'S', gradeDisplayMode: 'dual', twoTier: true, archetypeTier: 'B' }),
    { displayGrade: 'BS', displayRollGrade: 'S', hasHigherPotential: false }
  );
  assert.deepEqual(
    formatRollDisplayGrade({ activeGrade: 'A', potentialGrade: 'S', gradeDisplayMode: 'dual', twoTier: true, archetypeTier: 'S', isArmor: true }),
    { displayGrade: 'A➔S', displayRollGrade: 'A➔S', hasHigherPotential: true }
  );
}

// 4. compareGrades
{
  assert.equal(compareGrades('S+', '>=s'), true);
  assert.equal(compareGrades('A', '>=s'), false);
  assert.equal(compareGrades('S+', '>s'), true);
  assert.equal(compareGrades('B', '<=b+'), true);
  assert.equal(compareGrades('C', '<b'), true);
  assert.equal(compareGrades('BS+', '=bs+'), true);
  assert.equal(compareGrades('BS+', '=s+'), true);
  assert.equal(compareGrades('BS+', '=b'), true);
  assert.equal(compareGrades('F➔S+', '>=s'), true);
  assert.equal(compareGrades('F➔S+', 'f'), true);
  assert.equal(compareGrades('F➔S+', 'a'), false);
}

// 5. scoreSheetWeapon
{
  const scoringCtx = {
    aegisMode: 'pve',
    scoringSource: 'aegis',
    gradeSettings: defaultGradeSettings(),
    enhancedToNormalMap: {},
    perkNameToIcon: {},
    customGradeCache: new Map(),
  };

  // Exotic shortcut
  const exotic = makeWeapon({ name: 'Gjallarhorn', tier: 'S+', exoticViability: { tags: 'DPS' }, source: 'Exotic' });
  const exoticScore = scoreSheetWeapon(exotic, {}, [101], scoringCtx);
  assert.equal(exoticScore.result.grade, 'S+');
  assert.equal(exoticScore.result.matchPercentage, 100);
  assert.equal(exoticScore.potentialGrade, 'S+');

  // Perfect 5/5 & Omni roll
  const legend = makeWeapon({ barrel: 'Arrowhead Brake', mag: 'Appended Mag', perk1: 'Rewind Rounds', perk2: 'Bait and Switch', origin: 'Souldrinker' });
  const fullPerks = {
    1: { name: 'Arrowhead Brake', icon: '' },
    2: { name: 'Appended Mag', icon: '' },
    3: { name: 'Rewind Rounds', icon: '' },
    4: { name: 'Bait and Switch', icon: '' },
    5: { name: 'Souldrinker', icon: '' },
  };
  const perfect = scoreSheetWeapon(legend, fullPerks, [1, 2, 3, 4, 5], scoringCtx);
  assert.equal(perfect.result.grade, 'S+');
  assert.equal(perfect.result.isPerfect5of5, true);
  assert.equal(perfect.result.isOmniRoll, true);
  assert.equal(perfect.result.upgradeAvailable, false);

  // Selectable upgrade advice
  const selectable = scoreSheetWeapon(legend, fullPerks, [1, 2, 5], scoringCtx);
  assert.equal(selectable.result.upgradeAvailable, true);
  assert.equal(selectable.potentialGrade, 'S+');
  assert.ok(selectable.upgradeAdvice.includes('S+'));
}

console.log('Passed: weapon lookup variants, armor set fallbacks, grade formatting/comparison, and sheet scoring.');
