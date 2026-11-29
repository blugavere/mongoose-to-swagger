/**
 * Property test: the generated schema must describe the documents Mongoose actually accepts
 * and serializes.
 *
 * For each seed, a random value is generated *from the generated schema*; Mongoose must accept
 * it (`validate()`), and the document's JSON must validate against the schema with every
 * object closed (`additionalProperties: false`), so a missing, extra or mistyped field fails.
 */
import { expect } from 'chai';
import Ajv from 'ajv';
import addFormats from 'ajv-formats';
import m2s = require('../lib');
import { major } from './mongoose';
import { kitchenSinkModel } from './fixtures';

const ITERATIONS = Number(process.env.ROUNDTRIP_ITERATIONS ?? 300);

/** mulberry32: small, fast, seedable. */
const rngFor = (seed: number) => () => {
  seed |= 0;
  seed = (seed + 0x6D2B79F5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

type Rng = () => number;
const pick = <T>(rng: Rng, values: readonly T[]): T => values[Math.floor(rng() * values.length)];
const hex = (rng: Rng, length: number) => Array.from({ length }, () => pick(rng, '0123456789abcdef'.split(''))).join('');
const key = (rng: Rng) => pick(rng, ['alpha', 'beta', 'gamma', 'delta', 'k1', 'k2']);

/** Generate a value that satisfies `schema` and that Mongoose can cast. */
const generate = (schema: any, rng: Rng, depth = 0): unknown => {
  if (schema.anyOf) {
    return generate(pick(rng, schema.anyOf), rng, depth);
  }

  if (schema.enum) {
    return pick(rng, schema.enum);
  }

  switch (schema.type) {
    case 'string':
      if (schema.format === 'date-time') {
        return new Date(Math.floor(rng() * 2e12)).toISOString();
      }

      if (schema.format === 'uuid') {
        return `${hex(rng, 8)}-${hex(rng, 4)}-4${hex(rng, 3)}-a${hex(rng, 3)}-${hex(rng, 12)}`;
      }

      return hex(rng, 24); // valid for both String and ObjectId paths
    case 'integer':
      return 1 + Math.floor(rng() * 1000);
    case 'number':
      return 1 + Math.round(rng() * 100000) / 100;
    case 'boolean':
      return rng() < 0.5;
    case 'array':
      return depth > 6 ? [] : Array.from({ length: Math.floor(rng() * 4) }, () => generate(schema.items, rng, depth + 1));
    case 'object': {
      if (schema.additionalProperties) {
        const out: Record<string, unknown> = {};
        for (let i = Math.floor(rng() * 3); i > 0; i--) {
          out[key(rng)] = generate(schema.additionalProperties, rng, depth + 1);
        }

        return out;
      }

      const properties = schema.properties ?? {};
      if (Object.keys(properties).length === 0) {
        return { [key(rng)]: hex(rng, 6) }; // Mixed
      }

      const out: Record<string, unknown> = {};
      const required = new Set(schema.required ?? []);
      for (const [name, child] of Object.entries(properties)) {
        if (name === '_id' && rng() < 0.5) {
          continue; // let mongoose generate some ids
        }

        if (required.has(name) || rng() < 0.6) {
          out[name] = generate(child, rng, depth + 1);
        }
      }

      return out;
    }

    default:
      return hex(rng, 8);
  }
};

/** Close every object that declares properties, so extra fields fail validation. Mixed stays open. */
const closed = (schema: any): any => {
  if (Array.isArray(schema)) {
    return schema.map(closed);
  }

  if (schema === null || typeof schema !== 'object') {
    return schema;
  }

  const out: any = {};
  for (const [k, v] of Object.entries(schema)) {
    out[k] = k === 'properties' ? Object.fromEntries(Object.entries(v as object).map(([p, s]) => [p, closed(s)])) : closed(v);
  }

  if (out.type === 'object' && out.properties && Object.keys(out.properties).length > 0) {
    out.additionalProperties = false;
  }

  return out;
};

/** `validate()` exists on every major; `validateSync()` is deprecated in Mongoose 9. */
const validationError = async (doc: any): Promise<any> => {
  try {
    await doc.validate();
    return undefined;
  } catch (error) {
    return error;
  }
};

const ajvFor = () => {
  const ajv = new Ajv({ strict: false, allErrors: true });
  addFormats(ajv);
  for (const format of ['int32', 'int64', 'double', 'float']) {
    ajv.addFormat(format, true);
  }

  return ajv;
};

describe(`round trip: generated schema vs. Mongoose documents (mongoose ${major}, ${ITERATIONS} seeds)`, () => {
  const Model = kitchenSinkModel({ serializableOnly: true });
  const { title, ...rootSchema } = m2s(Model);
  const schema = { type: 'object', ...rootSchema };
  const validate = ajvFor().compile(closed(schema));

  it('the generated schema has a title', () => {
    expect(title).to.equal(Model.modelName);
  });

  it('every generated value is accepted by Mongoose and its JSON matches the schema', async () => {
    for (let seed = 1; seed <= ITERATIONS; seed++) {
      const input = generate(schema, rngFor(seed)) as Record<string, unknown>;
      const doc = new Model(input);
      const error = await validationError(doc);
      expect(error, `seed ${seed}: mongoose rejected ${JSON.stringify(input)}: ${error?.message}`).to.equal(undefined);
      const json = JSON.parse(JSON.stringify(doc.toJSON()));
      const ok = validate(json);
      expect(ok, `seed ${seed}: ${JSON.stringify(validate.errors)}\n${JSON.stringify(json)}`).to.equal(true);
    }
  });

  it('a document Mongoose rejects is also rejected by the schema', async () => {
    const doc = new Model({ name: 'x', status: 'not-a-status' });
    expect(await validationError(doc)).to.not.equal(undefined);
    expect(validate({ name: 'x', status: 'not-a-status' })).to.equal(false);
  });

  it('a document missing a required field fails both', async () => {
    const doc = new Model({ status: 'live' });
    expect((await validationError(doc))?.errors).to.have.property('name');
    expect(validate({ status: 'live' })).to.equal(false);
  });

  it('an extra field fails the closed schema, proving the check is strict', () => {
    expect(validate({ name: 'x', 'meta': { nested: { deep: 'y' } }, notInSchema: 1 })).to.equal(false);
    expect(validate({ name: 'x', 'meta': { nested: { deep: 'y' } } })).to.equal(true);
  });
});
