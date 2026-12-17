#!/usr/bin/env node
/**
 * CRATE WAVE 3 build gate: runs before tsc/vite build (npm prebuild).
 * Checks the 20 new OCEAN and DINOSAUR names and ids against the live 100
 * names and ids, plus crate names, descriptions and name lengths.
 */

import { build } from 'esbuild';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const tempDir = await mkdtemp(path.join(tmpdir(), 'neon-wave3-gate-'));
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

  const WAVE3 = ['ocean', 'dinosaur'];
  const WAVE3_LIVE = ['spaceship', 'animal', 'alien', 'car', 'christmas', 'sports', 'food', 'music', 'fantasy', 'robot'];
  const crateIds = crates.CRATES.map((crate) => crate.id);
  const liveCrates = crates.CRATES.filter((crate) => WAVE3_LIVE.includes(crate.id));
  const newCrates = crates.CRATES.filter((crate) => WAVE3.includes(crate.id));
  const rows = crates.CRATE_SKIN_ROWS;
  const toGateSkin = (row) => ({
    id: row.id,
    name: row.name,
    zhName: strings.STRINGS.zh[`skin.${row.id}.name`] ?? '',
  });
  const live = rows.filter((row) => WAVE3_LIVE.includes(row.crate)).map(toGateSkin);
  const added = rows.filter((row) => WAVE3.includes(row.crate)).map(toGateSkin);

  const report = gate.assertCrateWave3Names(live, added, {
    requireLiveCount: 100,
    requireAddedCount: 20,
  });

  const extra = [];
  if (liveCrates.length !== 10) extra.push(`live crate count is ${liveCrates.length}, expected 10`);
  if (JSON.stringify(crateIds.slice(10, 12)) !== JSON.stringify(WAVE3)) {
    extra.push(`picker order must place ocean, dinosaur at 11-12; got ${crateIds.join(', ')}`);
  }
  if (JSON.stringify(newCrates.map((crate) => crate.id)) !== JSON.stringify(WAVE3)) {
    extra.push(`wave 3 crates are ${newCrates.map((crate) => crate.id).join(', ')}, expected ocean, dinosaur`);
  }
  for (const crate of newCrates) {
    for (const suffix of ['name', 'desc']) {
      for (const locale of ['en', 'zh']) {
        const value = strings.STRINGS[locale][`crate.${crate.id}.${suffix}`] ?? '';
        if (!value) extra.push(`missing ${locale} crate.${crate.id}.${suffix}`);
        if (Array.from(value).length > 24) extra.push(`${locale} crate.${crate.id}.${suffix} is too long`);
      }
    }
    const en = strings.STRINGS.en[`crate.${crate.id}.name`] ?? '';
    if (Array.from(en).length > 14) extra.push(`EN crate name over 14 chars: ${en}`);
  }
  for (const crate of crates.CRATES) {
    const skins = rows.filter((row) => row.crate === crate.id);
    if (skins.length !== 10) extra.push(`${crate.id} has ${skins.length} skins, expected 10`);
  }
  for (const row of added) {
    if (!row.zhName) extra.push(`missing ZH name for ${row.id}`);
  }
  if (extra.length > 0) {
    throw new Error(`CRATE WAVE 3 crate/string gate failed:\n- ${extra.join('\n- ')}`);
  }

  console.log(
    `CRATE WAVE 3 name gate OK: ${report.checkedNew} new names/ids checked against ${report.checkedLive} live (100 live, 120 total).`,
  );
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
} finally {
  await rm(tempDir, { recursive: true, force: true });
}
