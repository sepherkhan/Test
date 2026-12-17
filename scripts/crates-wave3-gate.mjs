#!/usr/bin/env node
/**
 * CRATE build gate: runs before tsc/vite build (npm prebuild).
 * Checks the 100 new PICKLEBALL, GARDEN..DETECTIVE names and ids against the
 * live 120 names and ids, plus crate names, descriptions and name lengths.
 */

import { build } from 'esbuild';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const tempDir = await mkdtemp(path.join(tmpdir(), 'neon-wave4-gate-'));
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
  const strings = await load('strings', 'src/game/strings.ts');
  const gate = await load('gate', 'src/game/cratesWave3Gate.ts');

  const WAVE4 = ['garden', 'weather', 'toybox', 'school', 'camping', 'cinema', 'ninja', 'clinic', 'detective'];
  const NEW_CRATES = ['pickleball', ...WAVE4];
  const WAVE5_NEW = ['deep_sea', 'big_top', 'robot_lab', 'pirate_crew', 'frost', 'dino_park', 'bloom', 'ghosts', 'spellbook'];
  const WAVE6_NEW = ['volcano', 'arcade', 'desert', 'knight', 'jungle', 'clock_tower', 'dream', 'puzzle', 'night_market', 'fireworks'];
  const crateIds = crates.CRATES.map((crate) => crate.id);
  const liveCrates = crates.CRATES.filter((crate) => !NEW_CRATES.includes(crate.id) && !WAVE5_NEW.includes(crate.id) && !WAVE6_NEW.includes(crate.id));
  const newCrates = crates.CRATES.filter((crate) => NEW_CRATES.includes(crate.id));
  const rows = crates.CRATE_SKIN_ROWS;
  const toGateSkin = (row) => ({
    id: row.id,
    name: row.name,
    zhName: strings.STRINGS.zh[`skin.${row.id}.name`] ?? '',
  });
  const live = rows.filter((row) => !NEW_CRATES.includes(row.crate) && !WAVE5_NEW.includes(row.crate) && !WAVE6_NEW.includes(row.crate)).map(toGateSkin);
  const added = rows.filter((row) => NEW_CRATES.includes(row.crate)).map(toGateSkin);

  const report = gate.assertCrateWave3Names(live, added, {
    requireLiveCount: 120,
    requireAddedCount: 100,
  });

  const extra = [];
  if (liveCrates.length !== 12) extra.push(`live crate count is ${liveCrates.length}, expected 12`);
  const expectedTail = ['ocean', 'dinosaur', ...NEW_CRATES, ...WAVE5_NEW, ...WAVE6_NEW];
  if (JSON.stringify(crateIds.slice(-expectedTail.length)) !== JSON.stringify(expectedTail)) {
    extra.push(`picker order must end with ${expectedTail.join(', ')}; got ${crateIds.join(', ')}`);
  }
  if (JSON.stringify(newCrates.map((crate) => crate.id)) !== JSON.stringify(NEW_CRATES)) {
    extra.push(`new crates are ${newCrates.map((crate) => crate.id).join(', ')}, expected ${NEW_CRATES.join(', ')}`);
  }
  for (const crate of newCrates) {
    for (const suffix of ['name', 'desc']) {
      for (const locale of ['en', 'zh']) {
        const value = strings.STRINGS[locale][`crate.${crate.id}.${suffix}`] ?? '';
        if (!value) extra.push(`missing ${locale} crate.${crate.id}.${suffix}`);
        if (Array.from(value).length > 48) extra.push(`${locale} crate.${crate.id}.${suffix} is too long`);
      }
    }
    const en = strings.STRINGS.en[`crate.${crate.id}.name`] ?? '';
    if (Array.from(en).length > 14) extra.push(`EN crate name over 14 chars: ${en}`);
  }
  for (const crate of crates.CRATES) {
    const skins = rows.filter((row) => row.crate === crate.id);
    if (skins.length !== 10) extra.push(`${crate.id} has ${skins.length} skins, expected 10`);
  }
  for (const crate of newCrates.filter((entry) => WAVE4.includes(entry.id))) {
    const skins = rows.filter((row) => row.crate === crate.id);
    const counts = { common: 0, uncommon: 0, rare: 0, epic: 0 };
    for (const row of skins) {
      if (row.tier in counts) counts[row.tier]++;
    }
    if (JSON.stringify(counts) !== JSON.stringify({ common: 4, uncommon: 3, rare: 2, epic: 1 })) {
      extra.push(`${crate.id} tier shape is ${JSON.stringify(counts)}, expected 4/3/2/1`);
    }
    if (skins.some((row) => row.tier === 'legendary' || row.tier === 'secret')) {
      extra.push(`${crate.id} must not add legendary or secret skins`);
    }
    const seal = skins.find((row) => row.id === crates.CRATE_SECRET_IDS[crate.id]);
    if (!seal || seal.tier !== 'epic') extra.push(`${crate.id} must map its seal to its single Epic skin`);
  }
  const pickleballRows = rows.filter((row) => row.crate === 'pickleball');
  if (pickleballRows.length !== 10 || pickleballRows[9]?.id !== 'pickleball_dinklegend' || pickleballRows[9]?.tier !== 'secret') {
    extra.push('pickleball must keep Dink Legend as the secret skin at index 9');
  }
  if (extra.length > 0) {
    throw new Error(`CRATE crate/string gate failed:\n- ${extra.join('\n- ')}`);
  }

  console.log(
    `CRATE name gate OK: ${report.checkedNew} new names/ids checked against ${report.checkedLive} live (120 live, 100 added, 410 total in merged catalogue).`,
  );
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
} finally {
  await rm(tempDir, { recursive: true, force: true });
}
