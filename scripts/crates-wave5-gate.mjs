#!/usr/bin/env node
/**
 * CRATE WAVE 5 build gate: runs before tsc/vite build (npm prebuild).
 * Checks the 90 new DEEP SEA..SPELLBOOK names and ids against the existing 220
 * names and ids, plus crate order/colours, shapes, strings, secrets, totals,
 * and that odds and prices are unchanged (refunds match the merged 5/10/20/40/50 rule).
 */

import { build } from 'esbuild';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const tempDir = await mkdtemp(path.join(tmpdir(), 'neon-wave5-gate-'));
try {
  const load = async (name, entry) => {
    const outfile = path.join(tempDir, `${name}.mjs`);
    await build({
      entryPoints: [path.resolve(entry)],
      bundle: true,
      format: 'esm',
      platform: 'neutral',
      target: 'es2020',
      outfile,
      logLevel: 'silent',
    });
    return import(pathToFileURL(outfile).href);
  };
  const crates = await load('crates', 'src/game/crates.ts');
  const skins = await load('skins', 'src/game/skins.ts');
  const strings = await load('strings', 'src/game/strings.ts');
  const loot = await load('loot', 'src/game/loot.ts');
  const gate = await load('gate', 'src/game/cratesWave5Gate.ts');

  const WAVE5 = [
    'deep_sea',
    'big_top',
    'robot_lab',
    'pirate_crew',
    'frost',
    'dino_park',
    'bloom',
    'ghosts',
    'spellbook',
  ];
  const WAVE6 = [
    'volcano',
    'arcade',
    'desert',
    'knight',
    'jungle',
    'clock_tower',
    'dream',
    'puzzle',
    'night_market',
    'fireworks',
  ];
  const EXPECTED_COLORS = {
    deep_sea: '#00B8FF',
    big_top: '#FF5CA8',
    robot_lab: '#35E0A1',
    pirate_crew: '#FFB020',
    frost: '#8FD3FF',
    dino_park: '#8BE04E',
    bloom: '#E879F9',
    ghosts: '#B7C8FF',
    spellbook: '#00D8E8',
  };
  const SHAPES = [
    ['common', 'common', 'common', 'common', 'common', 'rare', 'rare', 'rare', 'epic', 'legendary'],
    ['common', 'common', 'common', 'common', 'common', 'rare', 'rare', 'rare', 'epic', 'legendary'],
    ['common', 'common', 'common', 'common', 'common', 'rare', 'rare', 'rare', 'epic', 'legendary'],
    ['common', 'common', 'common', 'common', 'common', 'rare', 'rare', 'rare', 'epic', 'legendary'],
    ['common', 'common', 'common', 'common', 'common', 'rare', 'rare', 'rare', 'epic', 'epic'],
    ['common', 'common', 'common', 'common', 'common', 'rare', 'rare', 'rare', 'epic', 'epic'],
    ['common', 'common', 'common', 'common', 'common', 'rare', 'rare', 'rare', 'epic', 'epic'],
    ['common', 'common', 'common', 'common', 'common', 'rare', 'rare', 'rare', 'epic', 'epic'],
    ['common', 'common', 'common', 'common', 'common', 'rare', 'rare', 'rare', 'epic', 'secret'],
  ];

  const crateIds = crates.CRATES.map((crate) => crate.id);
  const newCrates = crates.CRATES.filter((crate) => WAVE5.includes(crate.id));
  const rows = crates.CRATE_SKIN_ROWS;
  const toGateSkin = (row) => ({
    id: row.id,
    name: row.name,
    zhName: strings.STRINGS.zh[`skin.${row.id}.name`] ?? '',
  });
  const live = rows.filter((row) => !WAVE5.includes(row.crate) && !WAVE6.includes(row.crate)).map(toGateSkin);
  const added = rows.filter((row) => WAVE5.includes(row.crate)).map(toGateSkin);

  const report = gate.assertCrateWave5Names(live, added);

  const extra = [];
  const withoutWave6 = crateIds.filter((id) => !WAVE6.includes(id));
  if (JSON.stringify(withoutWave6.slice(-9)) !== JSON.stringify(WAVE5)) {
    extra.push(`picker order must end with ${WAVE5.join(', ')} before Wave 6; got ${withoutWave6.slice(-9).join(', ')}`);
  }
  if (JSON.stringify(crates.CRATE_WAVE5_IDS) !== JSON.stringify(WAVE5)) {
    extra.push(`CRATE_WAVE5_IDS is ${crates.CRATE_WAVE5_IDS.join(', ')}, expected ${WAVE5.join(', ')}`);
  }
  if (newCrates.length !== 9) extra.push(`wave 5 crate count is ${newCrates.length}, expected 9`);
  if (live.length !== 220) extra.push(`live skin count is ${live.length}, expected 220`);
  if (added.length !== 90) extra.push(`added skin count is ${added.length}, expected 90`);
  if (crates.CRATE_IDS.length !== 41) extra.push(`total crates is ${crates.CRATE_IDS.length}, expected 41`);
  if (new Set(crateIds).size !== crateIds.length) extra.push('crate ids must be unique');
  const crateEnNames = crates.CRATES.map((crate) => strings.STRINGS.en[`crate.${crate.id}.name`] ?? '');
  if (new Set(crateEnNames).size !== crateEnNames.length) extra.push('crate EN names must be unique');
  if (skins.ALL_SKINS.length !== 410) extra.push(`total skins is ${skins.ALL_SKINS.length}, expected 410`);

  const totals = { common: 0, rare: 0, epic: 0, legendary: 0, secret: 0 };
  WAVE5.forEach((crateId, index) => {
    const crate = newCrates.find((entry) => entry.id === crateId);
    if (!crate) {
      extra.push(`missing crate ${crateId}`);
      return;
    }
    if (crate.color !== EXPECTED_COLORS[crateId]) {
      extra.push(`${crateId} colour is ${crate.color}, expected ${EXPECTED_COLORS[crateId]}`);
    }
    for (const suffix of ['name', 'desc']) {
      for (const locale of ['en', 'zh']) {
        const value = strings.STRINGS[locale][`crate.${crate.id}.${suffix}`] ?? '';
        if (!value) extra.push(`missing ${locale} crate.${crate.id}.${suffix}`);
        if (Array.from(value).length > 24) extra.push(`${locale} crate.${crate.id}.${suffix} is too long`);
      }
    }
    const enCrate = strings.STRINGS.en[`crate.${crate.id}.name`] ?? '';
    if (Array.from(enCrate).length > 14) extra.push(`EN crate name over 14 chars: ${enCrate}`);
    if (strings.STRINGS.en[`crate.${crate.id}.desc`] !== crate.desc) {
      extra.push(`crate.${crate.id}.desc does not match crate def`);
    }
    const crateSkins = rows.filter((row) => row.crate === crate.id);
    if (crateSkins.length !== 10) extra.push(`${crateId} has ${crateSkins.length} skins, expected 10`);
    const tiers = crateSkins.map((row) => row.tier);
    if (JSON.stringify(tiers) !== JSON.stringify(SHAPES[index])) {
      extra.push(`${crateId} tier rows are ${tiers.join('/')}, expected ${SHAPES[index].join('/')}`);
    }
    if (new Set(crateSkins.map((row) => row.form)).size !== 10) {
      extra.push(`${crateId} forms must be unique`);
    }
    for (const row of crateSkins) {
      totals[row.tier]++;
      const expectedId = `${crate.id}_${row.name.toLowerCase().replace(/\s+/g, '_')}`;
      if (row.id !== expectedId) extra.push(`${row.id} must be ${expectedId}`);
      if (strings.STRINGS.en[`skin.${row.id}.name`] !== row.name) {
        extra.push(`skin.${row.id}.name mismatch in EN strings`);
      }
      if (!strings.STRINGS.zh[`skin.${row.id}.name`]) extra.push(`missing ZH name for ${row.id}`);
      if (row.palette.length !== 4) extra.push(`${row.id} palette has ${row.palette.length} colours, expected 4`);
      for (const hex of [...row.palette, row.ink]) {
        if (!/^#[0-9a-fA-F]{6}$/.test(hex)) extra.push(`${row.id} has bad colour ${hex}`);
      }
    }
    if (crateId === 'spellbook') {
      if (crates.CRATE_SECRET_IDS[crateId] !== 'spellbook_eclipse_owl') {
        extra.push('SPELLBOOK secret must be spellbook_eclipse_owl');
      }
    } else if (crates.CRATE_SECRET_IDS[crateId] !== undefined) {
      extra.push(`${crateId} must not have a secret`);
    }
  });
  const expectedTotals = { common: 45, rare: 27, epic: 13, legendary: 4, secret: 1 };
  for (const tier of Object.keys(expectedTotals)) {
    if (totals[tier] !== expectedTotals[tier]) {
      extra.push(`wave 5 ${tier} total is ${totals[tier]}, expected ${expectedTotals[tier]}`);
    }
  }
  const secretKeys = Object.keys(crates.CRATE_SECRET_IDS).sort();
  if (secretKeys.length !== 24) extra.push(`CRATE_SECRET_IDS has ${secretKeys.length} keys, expected 24`);
  if (crates.CRATE_SECRET_IDS.spellbook !== 'spellbook_eclipse_owl') extra.push('missing spellbook secret entry');

  // Odds and prices stay unchanged; refunds match the merged duplicate-skin rule.
  if (loot.LOOT_COST !== 50) extra.push(`LOOT_COST is ${loot.LOOT_COST}, expected 50`);
  if (loot.LOOT_TEN_COST !== 500) extra.push(`LOOT_TEN_COST is ${loot.LOOT_TEN_COST}, expected 500`);
  const expectedOdds = { common: 499000, rare: 300000, epic: 150000, legendary: 50000, secret: 1000 };
  for (const tier of Object.keys(expectedOdds)) {
    if (loot.LOOT_ODDS[tier] !== expectedOdds[tier]) {
      extra.push(`LOOT_ODDS.${tier} is ${loot.LOOT_ODDS[tier]}, expected ${expectedOdds[tier]}`);
    }
  }
  const expectedRefunds = { common: 5, rare: 10, epic: 20, legendary: 40, secret: 50 };
  for (const tier of Object.keys(expectedRefunds)) {
    if (loot.DUPLICATE_REFUND[tier] !== expectedRefunds[tier]) {
      extra.push(`DUPLICATE_REFUND.${tier} is ${loot.DUPLICATE_REFUND[tier]}, expected ${expectedRefunds[tier]}`);
    }
  }

  // Per-crate truth: the panel table equals the roll table, and every advertised Secret is reachable.
  for (const crateId of WAVE5) {
    const catalogue = skins.CRATE_LOOT_CATALOGUES[crateId] ?? [];
    const odds = loot.crateLootOdds(catalogue);
    const total = loot.LOOT_TIERS.reduce((sum, tier) => sum + odds[tier], 0);
    if (total !== loot.LOOT_ODDS_TOTAL) extra.push(`${crateId} odds sum is ${total}, expected ${loot.LOOT_ODDS_TOTAL}`);
    const hasLegendary = catalogue.some((entry) => entry.tier === 'legendary');
    const hasSecretRow = catalogue.some((entry) => entry.tier === 'secret');
    const expectedCrateOdds = {
      common: 499000,
      rare: 300000,
      epic: 150000 + (hasLegendary ? 0 : 50000 + (hasSecretRow ? 0 : 1000)),
      legendary: hasLegendary ? 50000 + (hasSecretRow ? 0 : 1000) : 0,
      secret: hasSecretRow ? 1000 : 0,
    };
    for (const tier of loot.LOOT_TIERS) {
      if (odds[tier] !== expectedCrateOdds[tier]) {
        extra.push(`${crateId} panel odds ${tier} is ${odds[tier]}, roll table is ${expectedCrateOdds[tier]}`);
      }
    }
    const advertised = crates.CRATE_SECRET_IDS[crateId];
    const reachable = loot.crateHasReachableSecret(catalogue);
    if (Boolean(advertised) !== reachable) {
      extra.push(`${crateId} advertises Secret=${Boolean(advertised)} but reachable=${reachable}`);
    }
    const secretRoll = loot.resolveLootOpen({ balance: 50, owned: [], count: 1, seed: 43, catalogue });
    if (advertised) {
      if (!secretRoll.ok || secretRoll.results[0].tier !== 'secret') {
        extra.push(`${crateId} advertised Secret ${advertised} is not produced by a Secret roll`);
      } else if (secretRoll.results[0].skinId !== advertised) {
        extra.push(`${crateId} Secret roll gives ${secretRoll.results[0].skinId}, expected ${advertised}`);
      }
    } else if (secretRoll.ok && secretRoll.results[0].tier === 'secret') {
      extra.push(`${crateId} has no advertised Secret but still produces a Secret result`);
    }
  }

  if (extra.length > 0) {
    throw new Error(`CRATE WAVE 5 catalogue gate failed:\n- ${extra.join('\n- ')}`);
  }

  console.log(
    `CRATE WAVE 5 name gate OK: ${report.checkedNew} new names/ids checked against ${report.checkedLive} live (${report.checkedLive} live, ${report.checkedNew} added, 410 total in merged catalogue).`,
  );
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
} finally {
  await rm(tempDir, { recursive: true, force: true });
}
