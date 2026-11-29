/**
 * Behaviour added after converting 98 real models from 11 production repos. Each block names the
 * pattern that the generated specs got wrong before.
 */
import { expect } from 'chai';
import SwaggerParser from '@apidevtools/swagger-parser';
import Ajv from 'ajv';
import m2s = require('../lib');
import mongoose, { Schema } from './mongoose';

const Types: any = Schema.Types;
let counter = 0;
const model = (schema: any) => mongoose.model(`Dogfood${++counter}`, schema);

describe('dogfooding fixes', () => {
  describe('validators with a JSON Schema equivalent', () => {
    it('maps min/max, minlength/maxlength and match', () => {
      const out = m2s(new Schema({
        rating: { type: Number, min: 0, max: 10 },
        mood: { type: Number, min: [1, 'too low'], max: [5, 'too high'] },
        caption: { type: String, maxlength: 280, minlength: 1 },
        title: { type: String, maxLength: 120, minLength: 3 },
        slug: { type: String, match: /^[a-z0-9-]+$/ },
        caseless: { type: String, match: /^abc$/i },
        when: { type: Date, min: new Date(0) },
      }));
      expect(out.properties.rating).to.deep.equal({ type: 'number', minimum: 0, maximum: 10 });
      expect(out.properties.mood).to.deep.equal({ type: 'number', minimum: 1, maximum: 5 });
      expect(out.properties.caption).to.deep.equal({ type: 'string', minLength: 1, maxLength: 280 });
      expect(out.properties.title).to.deep.equal({ type: 'string', minLength: 3, maxLength: 120 });
      expect(out.properties.slug).to.deep.equal({ type: 'string', pattern: '^[a-z0-9-]+$' });
      // a case-insensitive regex cannot be expressed as a JSON Schema pattern
      expect(out.properties.caseless).to.deep.equal({ type: 'string' });
      expect(out.properties.when).to.deep.equal({ type: 'string', format: 'date-time' });
    });

    it('applies element validators to array items', () => {
      const out = m2s(new Schema({ scores: [{ type: Number, min: 0, max: 100 }] }));
      expect(out.properties.scores).to.deep.equal({ type: 'array', items: { type: 'number', minimum: 0, maximum: 100 } });
    });

    it('Int32 and Double take min/max too', function () {
      if (!Types.Int32) {
        return this.skip();
      }

      const out = m2s(new Schema({ n: { type: Types.Int32, min: 1, max: 9 } }));
      expect(out.properties.n).to.deep.equal({ type: 'integer', format: 'int32', minimum: 1, maximum: 9 });
    });
  });

  describe('default: null (nullable fields)', () => {
    const schema = () => new Schema({
      notes: { type: String, default: null },
      depth: { type: Number, default: null },
      level: { type: String, enum: ['a', 'b'], default: null },
      owner: { type: Types.ObjectId, ref: 'User', default: null },
      name: { type: String, required: true, default: null },
      plain: String,
    });

    it('is not emitted unless openapi is set (1.x behaviour)', () => {
      const out = m2s(schema());
      expect(out.properties.notes).to.deep.equal({ type: 'string' });
    });

    it('openapi 3.1: type arrays, and null joins an enum', () => {
      const out = m2s(schema(), { openapi: '3.1' });
      expect(out.properties.notes).to.deep.equal({ type: ['string', 'null'] });
      expect(out.properties.depth).to.deep.equal({ type: ['number', 'null'] });
      expect(out.properties.level).to.deep.equal({ type: ['string', 'null'], enum: ['a', 'b', null] });
      expect(out.properties.name).to.deep.equal({ type: 'string' }); // required wins
      expect(out.properties.plain).to.deep.equal({ type: 'string' });
    });

    it('openapi 3.0: nullable: true', () => {
      const out = m2s(schema(), { openapi: '3.0' });
      expect(out.properties.notes).to.deep.equal({ type: 'string', nullable: true });
      expect(out.properties.level).to.deep.equal({ type: 'string', enum: ['a', 'b'], nullable: true });
    });

    it('swagger 2.0: x-nullable: true', () => {
      expect(m2s(schema(), { openapi: '2.0' }).properties.notes).to.deep.equal({ type: 'string', 'x-nullable': true });
    });

    it('leaves $ref fields bare', () => {
      expect(m2s(schema(), { openapi: '3.1', refs: true }).properties.owner).to.deep.equal({ $ref: '#/components/schemas/User' });
    });

    it('rejects an unknown openapi value', () => {
      expect(() => m2s(schema(), { openapi: '4' as any })).to.throw(TypeError, /openapi/);
    });

    for (const [openapi, docVersion] of [['3.0', '3.0.3'], ['3.1', '3.1.0']] as const) {
      it(`validates as OpenAPI ${docVersion}`, async () => {
        const { title, ...rest } = m2s(model(schema()), { openapi });
        const doc = { openapi: docVersion, info: { title: 't', version: '1' }, paths: {}, components: { schemas: { [title!]: rest } } };
        await SwaggerParser.validate(JSON.parse(JSON.stringify(doc)));
      });
    }

    it('a document with null defaults validates against the 3.1 schema', () => {
      const Model = model(schema());
      const { title, ...rest } = m2s(Model, { openapi: '3.1' });
      const json = JSON.parse(JSON.stringify(new Model({ name: 'x' }).toJSON()));
      expect(json.notes).to.equal(null);
      const validate = new Ajv({ strict: false }).compile({ type: 'object', ...rest });
      expect(validate(json), JSON.stringify(validate.errors)).to.equal(true);
      expect(title).to.be.a('string');
    });
  });

  describe("nullable: 'optional' (found by validating stored documents from a running API)", () => {
    it('marks every non-required field nullable, but not array elements', () => {
      const out = m2s(new Schema({
        character: String,
        name: { type: String, required: true },
        tags: [String],
        sub: new Schema({ a: String }),
      }), { openapi: '3.1', nullable: 'optional' });
      expect(out.properties.character).to.deep.equal({ type: ['string', 'null'] });
      expect(out.properties.name).to.deep.equal({ type: 'string' });
      expect(out.properties.tags).to.deep.equal({ type: ['array', 'null'], items: { type: 'string' } });
      expect(out.properties.sub.type).to.deep.equal(['object', 'null']);
      expect(out.properties.sub.properties.a).to.deep.equal({ type: ['string', 'null'] });
    });

    it('needs openapi to have any effect', () => {
      expect(m2s(new Schema({ a: String }), { nullable: 'optional' }).properties.a).to.deep.equal({ type: 'string' });
    });

    it('rejects an unknown value', () => {
      expect(() => m2s(new Schema({ a: String }), { nullable: 'always' as any })).to.throw(TypeError, /nullable/);
    });

    it('a stored document with an explicit null validates', () => {
      const Model = model(new Schema({ character: String, start: Date }));
      const { title, ...rest } = m2s(Model, { openapi: '3.1', nullable: 'optional' });
      const json = JSON.parse(JSON.stringify(new Model({ character: null, start: new Date() }).toJSON()));
      expect(json.character).to.equal(null);
      const validate = new Ajv({ strict: false }).compile({ type: 'object', ...rest });
      expect(validate(json), JSON.stringify(validate.errors)).to.equal(true);
      expect(title).to.be.a('string');
    });

    it('validates as OpenAPI 3.0 and 3.1', async () => {
      for (const [openapi, docVersion] of [['3.0', '3.0.3'], ['3.1', '3.1.0']] as const) {
        const { title, ...rest } = m2s(model(new Schema({ a: String, b: [Number], c: { d: String } })), { openapi, nullable: 'optional' });
        const doc = { openapi: docVersion, info: { title: 't', version: '1' }, paths: {}, components: { schemas: { [title!]: rest } } };
        await SwaggerParser.validate(JSON.parse(JSON.stringify(doc)));
      }
    });
  });

  describe('virtuals that Mongoose serializes', () => {
    it('includes id (and other virtuals) when toJSON.virtuals is on', () => {
      const schema = new Schema({ first: String, last: String }, { toJSON: { virtuals: true } });
      schema.virtual('fullName').get(function (this: any) {
        return `${this.first} ${this.last}`;
      });
      const out = m2s(schema);
      expect(out.properties.id).to.deep.equal({ type: 'string', readOnly: true });
      expect(out.properties.fullName).to.deep.equal({ readOnly: true });
    });

    it('does not include them otherwise, or when disabled', () => {
      const plain = new Schema({ a: String });
      plain.virtual('v').get(() => 1);
      expect(m2s(plain).properties).to.not.have.any.keys('id', 'v');
      const withVirtuals = new Schema({ a: String }, { toJSON: { virtuals: true } });
      expect(m2s(withVirtuals, { virtuals: false }).properties).to.not.have.property('id');
    });

    it('respects id: false, omitFields and populate virtuals', () => {
      const noId = new Schema({ a: String }, { id: false, toJSON: { virtuals: true } } as any);
      expect(m2s(noId).properties).to.not.have.property('id');
      const s = new Schema({ a: String }, { toJSON: { virtuals: true } });
      s.virtual('posts', { ref: 'Post', localField: '_id', foreignField: 'author' });
      s.virtual('secret').get(() => 'x');
      const out = m2s(s, { omitFields: ['secret'] });
      expect(out.properties).to.have.property('id');
      expect(out.properties).to.not.have.any.keys('posts', 'secret');
    });

    it('applies per schema: a subdocument with virtuals gets id even if the parent does not', () => {
      const child = new Schema({ b: String }, { toJSON: { virtuals: true } });
      const parent = new Schema({ child, children: [child] });
      const out = m2s(parent);
      expect(out.properties).to.not.have.property('id');
      expect(out.properties.child.properties).to.have.property('id');
      expect(out.properties.children.items.properties).to.have.property('id');
    });

    it('the JSON of a document with toJSON virtuals matches the schema', () => {
      const Model = model(new Schema({ name: String, tags: [String] }, { toJSON: { virtuals: true } }));
      const { title, ...rest } = m2s(Model);
      const json = JSON.parse(JSON.stringify(new Model({ name: 'n', tags: ['t'] }).toJSON()));
      const validate = new Ajv({ strict: false }).compile({ type: 'object', ...rest, additionalProperties: false });
      expect(validate(json), JSON.stringify(validate.errors)).to.equal(true);
      expect(title).to.equal(Model.modelName);
    });
  });
});
