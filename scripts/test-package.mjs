// Pack the built package, install the tarball into a throwaway project next to mongoose,
// and use it the way consumers do: CommonJS require, ESM import, and TypeScript types.
import { execSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const root = process.cwd();
const run = (cmd, cwd) => execSync(cmd, { cwd, stdio: ['ignore', 'pipe', 'inherit'] }).toString().trim();

const tarball = path.join(root, run('npm pack --silent', root).split('\n').pop());
const dir = mkdtempSync(path.join(tmpdir(), 'm2s-package-'));
try {
  writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'consumer', private: true }));
  run(`npm install --silent --no-audit --no-fund ${tarball} mongoose@9 typescript@5 @types/node@20`, dir);

  const listing = run(`tar -tzf ${tarball}`, root).split('\n').sort();
  const unexpected = listing.filter(f => !/^package\/(dist\/index\.(js|d\.ts|js\.map)|package\.json|README\.md|LICENSE|CHANGELOG\.md)$/.test(f));
  if (unexpected.length) throw new Error(`unexpected files in package: ${unexpected.join(', ')}`);

  writeFileSync(path.join(dir, 'cjs.cjs'), `
    const m2s = require('mongoose-to-swagger');
    const mongoose = require('mongoose');
    const Cat = mongoose.model('Cat', new mongoose.Schema({ name: { type: String, required: true }, owner: mongoose.Schema.Types.ObjectId }));
    const out = m2s(Cat);
    if (out.title !== 'Cat' || out.properties.owner.type !== 'string' || out.required[0] !== 'name') throw new Error(JSON.stringify(out));
    console.log('cjs ok');
  `);
  writeFileSync(path.join(dir, 'esm.mjs'), `
    import m2s from 'mongoose-to-swagger';
    import mongoose from 'mongoose';
    const out = m2s(new mongoose.Schema({ tags: [String] }));
    if (out.properties.tags.items.type !== 'string') throw new Error(JSON.stringify(out));
    console.log('esm ok');
  `);
  writeFileSync(path.join(dir, 'types.ts'), `
    import m2s = require('mongoose-to-swagger');
    import { Schema, model } from 'mongoose';
    const options: m2s.Options = { props: ['default'], omitFields: ['_id'], refs: '#/definitions/' };
    const result: m2s.ModelSchema = m2s(model('Dog', new Schema({ name: String })), options);
    const name: unknown = result.properties.name.type;
    const fields: m2s.Field[] = m2s.getFieldsFromMongooseSchema(new Schema({ a: String }));
    const t: ReturnType<typeof m2s.adjustType> = m2s.adjustType('String');
    console.log(name, fields.length, t);
  `);
  console.log(run('node cjs.cjs', dir));
  console.log(run('node esm.mjs', dir));
  run('npx tsc --noEmit --strict --esModuleInterop --skipLibCheck --module commonjs --moduleResolution node types.ts', dir);
  console.log('types ok');
  console.log(`package ok: ${listing.length} files`);
} finally {
  rmSync(dir, { recursive: true, force: true });
  rmSync(tarball, { force: true });
}
