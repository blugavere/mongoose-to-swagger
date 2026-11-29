/**
 * The output must be a valid schema object in every spec version people use it with:
 * Swagger 2.0, OpenAPI 3.0 and OpenAPI 3.1. Each document is validated with
 * @apidevtools/swagger-parser (the spec's own JSON schema plus semantic checks).
 */
import { expect } from 'chai';
import SwaggerParser from '@apidevtools/swagger-parser';
import m2s = require('../lib');
import { Schema, major } from './mongoose';
import { kitchenSinkModel } from './fixtures';

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value));

const userSchema = () => m2s(new Schema({ name: String, email: { type: String, required: true } }));

const strip = (schema: any) => {
  const { title, ...rest } = clone(schema);
  return title ? { title, ...rest } : rest;
};

describe(`OpenAPI validity (mongoose ${major})`, () => {
  it('produces a valid Swagger 2.0 definition', async () => {
    const Model = kitchenSinkModel({ union: false }); // Swagger 2.0 has no anyOf
    const doc = {
      swagger: '2.0',
      info: { title: 'test', version: '1.0.0' },
      paths: {},
      definitions: {
        KitchenSink: strip(m2s(Model, { refs: '#/definitions/', props: ['default'] })),
        User: strip(userSchema()),
      },
    };
    await SwaggerParser.validate(clone(doc) as any);
  });

  for (const openapi of ['3.0.3', '3.1.0']) {
    it(`produces a valid OpenAPI ${openapi} document`, async () => {
      const Model = kitchenSinkModel({ union: true });
      const doc = {
        openapi,
        info: { title: 'test', version: '1.0.0' },
        paths: {},
        components: {
          schemas: {
            KitchenSink: strip(m2s(Model, { refs: true, props: ['default'] })),
            User: strip(userSchema()),
          },
        },
      };
      await SwaggerParser.validate(clone(doc) as any);
    });
  }

  it('every nested `type` is a JSON Schema type (OpenAPI 3.1 validation alone does not catch this)', () => {
    const valid = new Set(['string', 'number', 'integer', 'boolean', 'array', 'object']);
    const seen = new Set<string>();
    const walk = (node: any, path: string) => {
      if (Array.isArray(node)) {
        node.forEach((child, i) => walk(child, `${path}[${i}]`));
        return;
      }

      if (node === null || typeof node !== 'object') {
        return;
      }

      for (const [key, child] of Object.entries(node)) {
        if (key === 'properties') {
          for (const [name, prop] of Object.entries(child as object)) {
            walk(prop, `${path}.properties.${name}`);
          }
        } else if (key === 'type') {
          seen.add(child as string);
          expect(valid.has(child as string), `${path}.type = ${child}`).to.equal(true);
        } else if (['items', 'additionalProperties', 'anyOf'].includes(key)) {
          walk(child, `${path}.${key}`);
        }
      }
    };

    walk(m2s(kitchenSinkModel()), 'root');
    expect([...seen]).to.include.members(['string', 'number', 'boolean', 'array', 'object']);
  });

  it('rejects a broken document, so the checks above are meaningful', async () => {
    const doc = {
      openapi: '3.0.3',
      info: { title: 'test', version: '1.0.0' },
      paths: {},
      components: { schemas: { Broken: { type: 'schemaobjectid' } } },
    };
    let failed = false;
    try {
      await SwaggerParser.validate(clone(doc) as any);
    } catch {
      failed = true;
    }

    expect(failed).to.equal(true);
  });

  it('output is plain JSON (no functions, undefined or class instances)', () => {
    const out = m2s(kitchenSinkModel(), { props: ['default', 'min'] });
    expect(clone(out)).to.deep.equal(JSON.parse(JSON.stringify(out)));
    const walk = (value: unknown, path: string) => {
      if (value === null || ['string', 'number', 'boolean'].includes(typeof value)) {
        return;
      }

      expect(typeof value, path).to.equal('object');
      const proto = Object.getPrototypeOf(value);
      expect(proto === Object.prototype || proto === Array.prototype, `${path} is a ${proto?.constructor?.name}`).to.equal(true);
      for (const [key, child] of Object.entries(value as object)) {
        expect(child, `${path}.${key}`).to.not.equal(undefined);
        walk(child, `${path}.${key}`);
      }
    };

    const { title, ...rest } = out;
    expect(title).to.be.a('string');
    walk(rest, 'root');
  });
});
