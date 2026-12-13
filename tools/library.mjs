#!/usr/bin/env node
/**
 * Library build tool.
 *   npm run library        scans /library, validates every resource and (re)writes the manifests + pack.json resource list
 *   npm run library:check  same validation, writes nothing, exits 1 when a manifest is stale or any resource is invalid (used by CI)
 * It uses the same plugins, schemas and dependency resolver as the app, so what passes here loads in the Viewer.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TYPE_PLUGINS } from '../js/library/types/index.js';
import { ResourceRegistry } from '../js/library/ResourceRegistry.js';
import { resolveDependencies } from '../js/library/DependencyResolver.js';
import { PACK_SCHEMA, LIBRARY_SCHEMA } from '../js/library/LibraryManager.js';
import { validate } from '../js/library/schema.js';
import { satisfies } from '../js/library/semver.js';
import { hashTexts } from '../js/library/hash.js';
import { extOf } from '../js/library/sources.js';
import { THREE_PIN } from '../js/library/contracts.js';
import { APP_VERSION } from '../js/utils/Validation.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), LIB = path.join(ROOT, 'library');
const check = process.argv.includes('--check');
const errors = [], stale = [], written = [];
const rel = p => path.relative(ROOT, p).split(path.sep).join('/');
const json = v => JSON.stringify(v, null, 2) + '\n';

function emit(file, content) {
  const cur = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
  if (cur === content) return;
  if (check) stale.push(rel(file)); else { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, content); written.push(rel(file)); }
}

const registry = new ResourceRegistry(), manifests = [];
for (const plugin of TYPE_PLUGINS) {
  const dir = path.join(LIB, plugin.folder);
  if (!fs.existsSync(dir)) { if (!check) fs.mkdirSync(dir, { recursive: true }); }
  const names = fs.existsSync(dir) ? fs.readdirSync(dir).filter(n => !n.startsWith('.') && n !== 'manifest.json' && fs.statSync(path.join(dir, n)).isFile()).sort() : [];
  const bad = names.filter(n => !plugin.extensions.includes(extOf(n)));
  for (const n of bad) errors.push(`${plugin.folder}/${n}: file type not allowed for ${plugin.type} resources (allowed: ${plugin.extensions.join(', ')}); executable code is never loaded`);
  const groups = plugin.group(names.filter(n => !bad.includes(n))), entries = [];
  for (const g of groups) {
    const label = `${plugin.folder}/${Object.values(g.files).join(' + ')}`;
    if (g.error) { errors.push(g.error); continue; }
    try {
      const texts = {}; for (const [role, name] of Object.entries(g.files)) texts[role] = fs.readFileSync(path.join(dir, name), 'utf8');
      const res = plugin.parse(texts, { name: label, files: g.files }), out = plugin.validate(res);
      for (const m of out.errors) errors.push(`${label}: ${m}`);
      if (out.errors.length) continue;
      for (const m of out.warnings) console.warn(`warning ${label}: ${m}`);
      const summary = plugin.summary(res, out), single = g.files.main ? { file: g.files.main } : {};
      entries.push({ id: res.id, type: res.type, schemaVersion: res.schemaVersion, version: res.version, label: res.label, ...(res.order !== undefined ? { order: res.order } : {}),
        ...(res.aliases?.length ? { aliases: res.aliases } : {}), ...single, ...summary, hash: await hashTexts(Object.keys(texts).sort().map(k => texts[k])) });
      try { registry.register(res, { file: label }); } catch (e) { errors.push(`${label}: ${e.message}`); }
    } catch (e) { errors.push(`${label}: ${e.message}`); }
  }
  entries.sort((a, b) => a.id.localeCompare(b.id));
  manifests.push({ plugin, entries });
}

const { problems } = resolveDependencies(registry, { appVersion: APP_VERSION });
for (const p of problems) errors.push(`${registry.entry(p.id).meta.file}: ${p.id}: ${p.reason}`);

// pack.json: hand-written metadata is kept, the resource list is generated
const packFile = path.join(LIB, 'pack.json');
let pack = fs.existsSync(packFile) ? JSON.parse(fs.readFileSync(packFile, 'utf8')) : { schemaVersion: LIBRARY_SCHEMA, id: 'local.pack', name: 'Local library', author: 'unknown', version: '1.0.0', requires: { app: `>=${APP_VERSION}` }, dependencies: [] };
pack = { ...pack, resources: [...registry.all().map(e => e.res.id)].sort() };
const pv = validate(pack, PACK_SCHEMA, 'pack.json'); pv.errors.forEach(m => errors.push(`library/${m}`));
if (!pv.errors.length && !satisfies(APP_VERSION, pack.requires.app)) errors.push(`library/pack.json: requires app ${pack.requires.app} but this app is ${APP_VERSION}`);

// three.js is pinned: shader contracts were verified against exactly this version
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')), html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
if (pkg.devDependencies?.three !== THREE_PIN) errors.push(`package.json: three must be pinned to exactly ${THREE_PIN} (found ${pkg.devDependencies?.three}); re-verify the shader contracts before changing it`);
if (!html.includes(`three@${THREE_PIN}/`)) errors.push(`index.html: the import map must load three@${THREE_PIN}`);

if (!errors.length) {
  for (const { plugin, entries } of manifests) emit(path.join(LIB, plugin.folder, 'manifest.json'), json({ schemaVersion: LIBRARY_SCHEMA, type: plugin.type, resources: entries }));
  emit(packFile, json(pack));
}
if (errors.length) { console.error(`Library: ${errors.length} problem(s)\n` + errors.map(e => '  - ' + e).join('\n')); process.exit(1); }
if (stale.length) { console.error('Library manifests are out of date. Run "npm run library" and commit the result:\n' + stale.map(s => '  - ' + s).join('\n')); process.exit(1); }
console.log(written.length ? `Library updated: ${written.join(', ')}` : `Library OK: ${registry.all().length} resources (${manifests.map(m => `${m.entries.length} ${m.plugin.type}`).join(', ')})`);
