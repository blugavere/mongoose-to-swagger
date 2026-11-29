/**
 * The public surface: the default export, `adjustType`, `getFieldsFromMongooseSchema`, options
 * handling and input validation.
 */
import { expect } from 'chai';
import m2s = require('../lib');
import mongoose, { Schema } from './mongoose';

describe('public API', () => {
  describe('exports', () => {
    it('is callable as the module itself and as .default (ESM interop)', () => {
      expect(m2s).to.be.a('function');
      expect(m2s.default).to.equal(m2s);
      expect(m2s.adjustType).to.be.a('function');
      expect(m2s.getFieldsFromMongooseSchema).to.be.a('function');
    });
  });

  describe('adjustType', () => {
    const cases: Array<[unknown, string | null]> = [
      ['String', 'string'], ['string', 'string'], [String, 'string'],
      ['ObjectId', 'string'], ['ObjectID', 'string'], ['SchemaObjectId', 'string'], ['schemaobjectid', 'string'],
      ['UUID', 'string'], ['Buffer', 'string'], [Buffer, 'string'], [Date, 'string'], ['Date', 'string'],
      [Number, 'number'], ['Number', 'number'], ['Decimal128', 'number'], ['Double', 'number'],
      ['Int32', 'integer'], ['BigInt', 'integer'],
      [Boolean, 'boolean'], ['boolean', 'boolean'],
      [Array, 'array'], [[String], 'array'], ['DocumentArray', 'array'],
      [Map, 'map'], ['Map', 'map'],
      ['Mixed', 'object'], [Object, 'object'], [{}, 'object'],
      [{ type: String }, 'string'], [{ type: [Number] }, 'array'],
      [null, null], [undefined, null], ['', null], ['NotAType', null],
    ];
    for (const [input, expected] of cases) {
      it(`${typeof input === 'function' ? input.name : JSON.stringify(input)} → ${expected}`, () => {
        expect(m2s.adjustType(input)).to.equal(expected);
      });
    }

    it('maps compiled SchemaTypes by their instance', () => {
      const schema = new Schema({ a: String, b: Schema.Types.ObjectId, c: [Number] });
      expect(m2s.adjustType(schema.path('a'))).to.equal('string');
      expect(m2s.adjustType(schema.path('b'))).to.equal('string');
      expect(m2s.adjustType(schema.path('c'))).to.equal('array');
    });

    it('returns null for a virtual', () => {
      const schema = new Schema({});
      const virtual = schema.virtual('v').get(() => 1);
      expect(m2s.adjustType(virtual)).to.equal(null);
    });
  });

  describe('getFieldsFromMongooseSchema', () => {
    it('returns root fields with a field name and boolean required', () => {
      const fields = m2s.getFieldsFromMongooseSchema(new Schema({
        a: { type: String, required: true },
        b: Number,
        nested: { c: { type: String, required: true } },
      }));
      const byName = Object.fromEntries(fields.map(f => [f.field, f]));
      expect(byName.a).to.deep.equal({ type: 'string', field: 'a', required: true });
      expect(byName.b).to.deep.equal({ type: 'number', field: 'b' });
      // an object with its own required children keeps the array (valid schema)
      expect(byName.nested.required).to.deep.equal(['c']);
      expect(byName._id).to.deep.equal({ type: 'string', field: '_id' });
    });

    it('works with no options, like 1.x', () => {
      expect(() => m2s.getFieldsFromMongooseSchema(new Schema({ a: String }))).to.not.throw();
    });
  });

  describe('root schema', () => {
    it("is typed as an object, so a $ref to it rejects non-objects", () => {
      const out = m2s(new Schema({ name: String }));
      expect(out.type).to.equal('object');
      expect(Object.keys(out)).to.deep.equal(['title', 'type', 'properties']);
    });
  });

  describe('input forms', () => {
    it('accepts a model, a schema, { schema } and { schema, modelName }', () => {
      const schema = new Schema({ a: String });
      const Model = mongoose.model(`ApiInput${Date.now()}`, schema);
      expect(m2s(Model).title).to.equal(Model.modelName);
      expect(m2s(schema).title).to.equal(undefined);
      expect(m2s({ schema }).title).to.equal(undefined);
      expect(m2s({ schema, modelName: 'Named' }).title).to.equal('Named');
      for (const out of [m2s(Model), m2s(schema), m2s({ schema })]) {
        expect(out.properties.a).to.deep.equal({ type: 'string' });
      }
    });

    it('throws a TypeError for non-schemas', () => {
      for (const bad of [undefined, null, 1, 'x', [], {}, { schema: {} }, { tree: {} }]) {
        expect(() => m2s(bad as any), JSON.stringify(bad)).to.throw(TypeError, /mongoose-to-swagger/);
      }
    });

    it('does not mutate the schema or options', () => {
      const schema = new Schema({ a: { type: String, enum: ['x'], required: true }, list: [{ b: String }] });
      const before = JSON.stringify(schema.obj);
      const options = { props: ['default'], omitFields: ['list.b'] };
      const optionsBefore = JSON.stringify(options);
      m2s(schema, options);
      m2s(schema, options);
      expect(JSON.stringify(schema.obj)).to.equal(before);
      expect(JSON.stringify(options)).to.equal(optionsBefore);
    });

    it('is deterministic', () => {
      const schema = new Schema({ a: String, b: { c: [Number] }, d: new Schema({ e: Boolean }) });
      expect(JSON.stringify(m2s(schema))).to.equal(JSON.stringify(m2s(schema)));
    });

    it('returns fresh objects each call (callers can mutate the result safely)', () => {
      const schema = new Schema({ tags: { type: [String], enum: ['a'] } });
      const first = m2s(schema);
      first.properties.tags.items.enum.push('mutated');
      expect(m2s(schema).properties.tags.items.enum).to.deep.equal(['a']);
    });
  });

  describe('options', () => {
    it('custom props never overwrite structural keys', () => {
      const out = m2s(new Schema({ list: { type: [String], items: 'nope', properties: 'nope' } } as any), {
        props: ['items', 'properties', 'type'],
      });
      expect(out.properties.list).to.deep.equal({ type: 'array', items: { type: 'string' } });
    });

    it('copies arbitrary meta props, including falsy values', () => {
      const out = m2s(new Schema({
        a: { type: String, example: '', deprecated: false, minLength: 0, readOnly: true },
      } as any), { props: ['example', 'deprecated', 'minLength', 'readOnly'] });
      expect(out.properties.a).to.deep.equal({ type: 'string', example: '', deprecated: false, minLength: 0, readOnly: true });
    });

    it('omitMongooseInternals: false keeps __v and an explicit id path', () => {
      const Model = mongoose.model(`ApiInternals${Date.now()}`, new Schema({ name: String }));
      expect(m2s(Model).properties).to.not.have.property('__v');
      expect(m2s(Model, { omitMongooseInternals: false }).properties).to.have.property('__v');
    });

    it('emits enum only when it has values', () => {
      const out = m2s(new Schema({ a: String, b: { type: String, enum: [] } }));
      expect(out.properties.a).to.deep.equal({ type: 'string' });
      expect(out.properties.b).to.deep.equal({ type: 'string' });
    });
  });

  describe('enum forms', () => {
    it('reads { values, message } and plain-object (TypeScript enum) forms', () => {
      enum Color { Red = 'red', Blue = 'blue' }
      const out = m2s(new Schema({
        level: { type: Number, enum: { values: [1, 2], message: 'bad level' } },
        color: { type: String, enum: Object.values(Color) },
        colorObj: { type: String, enum: Color },
        sizes: { type: [Number], enum: [1, 2, 3] },
      } as any));
      expect(out.properties.level.enum).to.deep.equal([1, 2]);
      expect(out.properties.color.enum).to.deep.equal(['red', 'blue']);
      expect(out.properties.colorObj.enum).to.have.members(['red', 'blue']);
      expect(out.properties.sizes).to.deep.equal({ type: 'array', items: { type: 'number', enum: [1, 2, 3] } });
    });

    it('enum is always extracted, like 1.x', () => {
      const out = m2s(new Schema({ a: { type: String, enum: ['x'] } }), { props: [] });
      expect(out.properties.a.enum).to.deep.equal(['x']);
    });
  });

  describe('custom SchemaTypes', () => {
    it('falls back to {} for an unknown type and keeps meta props', () => {
      class Email extends (mongoose.SchemaType as any) {
        constructor(key: string, options: any) {
          super(key, options, 'Email');
        }

        cast(value: unknown) {
          return String(value);
        }
      }
      (Schema.Types as any).Email = Email;
      try {
        const out = m2s(new Schema({ contact: { type: Email, description: 'work email', required: true } } as any));
        expect(out.properties.contact).to.deep.equal({ description: 'work email' });
        expect(out.required).to.deep.equal(['contact']);
      } finally {
        delete (Schema.Types as any).Email;
      }
    });
  });
});
