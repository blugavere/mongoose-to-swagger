/**
 * One regression test per reported issue and pull request, so each fix is pinned to the
 * report that motivated it. "upstream" = giddyinc/mongoose-to-swagger, "fork" =
 * blugavere/mongoose-to-swagger.
 */
import { expect } from 'chai';
import m2s = require('../lib');
import mongoose, { Schema, major } from './mongoose';

const Types: any = Schema.Types;
let modelCounter = 0;
const model = (schema: any) => mongoose.model(`IssueModel${++modelCounter}`, schema);

describe('reported issues and pull requests', () => {
  describe('fork PR #5 / fork #3: ObjectId, Buffer and UUID map to valid types', () => {
    it('ObjectId and ObjectId refs are strings', () => {
      const out = m2s(new Schema({
        owner: { type: Types.ObjectId, ref: 'User' },
        plain: Types.ObjectId,
        ids: [Types.ObjectId],
        refs: [{ type: Types.ObjectId, ref: 'User' }],
      }));
      expect(out.properties.owner).to.deep.equal({ type: 'string' });
      expect(out.properties.plain).to.deep.equal({ type: 'string' });
      expect(out.properties.ids).to.deep.equal({ type: 'array', items: { type: 'string' } });
      expect(out.properties.refs).to.deep.equal({ type: 'array', items: { type: 'string' } });
      expect(out.properties._id).to.deep.equal({ type: 'string' });
    });

    it('Buffer is a string', () => {
      expect(m2s(new Schema({ blob: Buffer })).properties.blob).to.deep.equal({ type: 'string' });
    });

    it('UUID is a string with format uuid', function () {
      if (!Types.UUID) {
        return this.skip();
      }

      const out = m2s(new Schema({ authorId: { type: Types.UUID } }));
      expect(out.properties.authorId).to.deep.equal({ type: 'string', format: 'uuid' });
    });

    it('never emits a mongoose-internal type name', () => {
      const definition: Record<string, unknown> = {
        a: String, b: Number, c: Date, d: Boolean, e: Buffer, f: Types.ObjectId, g: Types.Decimal128, h: Types.Mixed,
        i: [String], j: { type: Map, of: String }, k: new Schema({ x: String }),
      };
      for (const name of ['UUID', 'BigInt', 'Double', 'Int32']) {
        if (Types[name]) {
          definition[name] = Types[name];
        }
      }

      const out = m2s(new Schema(definition as any));
      const valid = new Set(['string', 'number', 'integer', 'boolean', 'array', 'object']);
      for (const [key, value] of Object.entries(out.properties)) {
        expect(valid.has(value.type as string), `${key}: ${value.type}`).to.equal(true);
      }
    });
  });

  describe('upstream PR #62: arrays declared as SchemaType instances (Schema#pick)', () => {
    it('does not crash on a pick()-ed array path', () => {
      const base = new Schema({ tags: [String], name: String });
      const out = m2s((base as any).pick(['tags']));
      expect(out.properties.tags).to.deep.equal({ type: 'array', items: { type: 'string' } });
      expect(out.properties.name).to.equal(undefined);
    });

    it('does not crash on a pick()-ed document array', () => {
      const base = new Schema({ lines: [{ sku: { type: String, required: true } }] });
      const out = m2s((base as any).pick(['lines']));
      expect(out.properties.lines.type).to.equal('array');
      expect(out.properties.lines.items!.properties!.sku).to.deep.equal({ type: 'string' });
      expect(out.properties.lines.items!.required).to.deep.equal(['sku']);
    });
  });

  describe('upstream PR #51 / upstream #36: fields named description, enum or required', () => {
    it('a nested field named description is a property, not schema metadata', () => {
      const out = m2s(new Schema({
        servicesRendered: [{
          _id: false,
          service: { type: Types.ObjectId, ref: 'Service' },
          description: String,
          quantity: Number,
        }],
        meta: { description: String, enum: String, required: Boolean },
      }));
      const items = out.properties.servicesRendered.items!;
      expect(items.description).to.equal(undefined);
      expect(items.properties!.description).to.deep.equal({ type: 'string' });
      expect(out.properties.meta.description).to.equal(undefined);
      expect(out.properties.meta.enum).to.equal(undefined);
      expect(out.properties.meta.required).to.equal(undefined);
      expect(out.properties.meta.properties).to.have.keys('description', 'enum', 'required');
      expect(JSON.stringify(out)).to.not.include('function');
    });
  });

  describe('upstream PR #50: no empty required arrays', () => {
    it('omits required[] on array items with no required fields', () => {
      const out = m2s(new Schema({ list: [{ a: String }] }));
      expect(out.properties.list.items).to.not.have.property('required');
    });

    it('omits required[] on nested objects and subdocuments with no required fields', () => {
      const out = m2s(new Schema({ nested: { a: String }, sub: new Schema({ b: String }) }));
      expect(out.properties.nested).to.not.have.property('required');
      expect(out.properties.sub).to.not.have.property('required');
    });
  });

  describe('fork PR #4: array enums and nested required', () => {
    it('puts an array enum on items', () => {
      const out = m2s(new Schema({ tags: { type: [String], enum: ['a', 'b'] } }));
      expect(out.properties.tags).to.deep.equal({ type: 'array', items: { type: 'string', enum: ['a', 'b'] } });
    });

    it('puts an element enum on items', () => {
      const out = m2s(new Schema({ tags: [{ type: String, enum: ['x', 'y'] }] }));
      expect(out.properties.tags).to.deep.equal({ type: 'array', items: { type: 'string', enum: ['x', 'y'] } });
    });

    it('collects required fields of a plain nested object onto that object', () => {
      const out = m2s(new Schema({ addr: { street: { type: String, required: true }, zip: String } }));
      expect(out.properties.addr.required).to.deep.equal(['street']);
      expect(out.properties.addr.properties!.street).to.deep.equal({ type: 'string' });
      // Mongoose validates addr.street on every save, so addr itself is required
      expect(out.required).to.deep.equal(['addr']);
    });

    it('collects required fields of a single nested subdocument', () => {
      const out = m2s(new Schema({ sub: new Schema({ a: { type: String, required: true }, b: String }) }));
      expect(out.properties.sub.required).to.deep.equal(['a']);
    });

    it('maps a Union to anyOf (Mongoose 9+)', function () {
      if (!Types.Union) {
        return this.skip();
      }

      const out = m2s(new Schema({ value: { type: Types.Union, of: [String, Number] } }));
      expect(out.properties.value).to.deep.equal({ anyOf: [{ type: 'string' }, { type: 'number' }] });
    });
  });

  describe('upstream #64: Maximum call stack size exceeded', () => {
    it('handles an array of subdocument schemas with a default', () => {
      const subSchema = new Schema({ example: { type: 'string', required: true } }, { timestamps: false, _id: false });
      const exampleSchema = new Schema({ subschema: { type: [subSchema], default: [] } }, { timestamps: true, _id: true });
      const out = m2s(exampleSchema);
      expect(out.properties.subschema.items!.properties).to.deep.equal({ example: { type: 'string' } });
      expect(out.properties.subschema.items!.required).to.deep.equal(['example']);
      expect(out.properties.createdAt).to.deep.equal({ type: 'string', format: 'date-time' });
    });

    it('terminates on a recursive schema', () => {
      const node = new Schema({ name: String });
      node.add({ children: [node], parent: node });
      const out = m2s(node);
      expect(out.properties.name).to.deep.equal({ type: 'string' });
      expect(out.properties.children).to.deep.equal({ type: 'array', items: { type: 'object' } });
      expect(out.properties.parent).to.deep.equal({ type: 'object' });
    });

    it('terminates on mutually recursive schemas', () => {
      const a = new Schema({ name: String });
      const b = new Schema({ label: String, a: [a] });
      a.add({ bs: [b] });
      const out = m2s(a);
      const bItems = out.properties.bs.items!;
      expect(bItems.properties!.label).to.deep.equal({ type: 'string' });
      expect(bItems.properties!.a).to.deep.equal({ type: 'array', items: { type: 'object' } });
    });
  });

  describe('upstream #63: $ref to components', () => {
    it('is off by default', () => {
      const out = m2s(new Schema({ owner: { type: Types.ObjectId, ref: 'User' } }));
      expect(out.properties.owner).to.deep.equal({ type: 'string' });
    });

    it('emits $ref for refs when enabled (OpenAPI 3 prefix)', () => {
      const out = m2s(new Schema({
        owner: { type: Types.ObjectId, ref: 'User' },
        tags: [{ type: Types.ObjectId, ref: 'Tag' }],
        tagsAlt: { type: [Types.ObjectId], ref: 'Tag' },
        noRef: Types.ObjectId,
      }), { refs: true });
      expect(out.properties.owner).to.deep.equal({ $ref: '#/components/schemas/User' });
      expect(out.properties.tags).to.deep.equal({ type: 'array', items: { $ref: '#/components/schemas/Tag' } });
      expect(out.properties.tagsAlt).to.deep.equal({ type: 'array', items: { $ref: '#/components/schemas/Tag' } });
      expect(out.properties.noRef).to.deep.equal({ type: 'string' });
    });

    it('accepts a custom prefix (Swagger 2.0) and a Model as ref', () => {
      const User = model(new Schema({ name: String }));
      const out = m2s(new Schema({ owner: { type: Types.ObjectId, ref: User } }), { refs: '#/definitions/' });
      expect(out.properties.owner).to.deep.equal({ $ref: `#/definitions/${User.modelName}` });
    });

    it('ignores dynamic ref functions', () => {
      const out = m2s(new Schema({ owner: { type: Types.ObjectId, ref: () => 'User' } }), { refs: true });
      expect(out.properties.owner).to.deep.equal({ type: 'string' });
    });

    it('keeps required on a $ref field', () => {
      const out = m2s(new Schema({ owner: { type: Types.ObjectId, ref: 'User', required: true } }), { refs: true });
      expect(out.required).to.deep.equal(['owner']);
      expect(out.properties.owner).to.deep.equal({ $ref: '#/components/schemas/User' });
    });
  });

  describe('upstream #61: default: null is kept', () => {
    it('keeps null defaults and drops function defaults', () => {
      const out = m2s(new Schema({
        a: { type: String, default: null },
        b: { type: Number, default: 0 },
        c: { type: Date, default: Date.now },
        d: { type: String },
      }), { props: ['default'] });
      expect(out.properties.a).to.deep.equal({ type: 'string', default: null });
      expect(out.properties.b).to.deep.equal({ type: 'number', default: 0 });
      expect(out.properties.c).to.deep.equal({ type: 'string', format: 'date-time' });
      expect(out.properties.d).to.deep.equal({ type: 'string' });
    });
  });

  describe("upstream #58 / fork #2: Cannot read properties of undefined (reading 'tree')", () => {
    it('explains what went wrong when given something that is not a model or schema', () => {
      const Job = model(new Schema({ title: String }));
      expect(() => m2s({ Job } as any)).to.throw(TypeError, /expected a Mongoose model.*keys \[Job\]/);
      expect(() => m2s(undefined)).to.throw(TypeError, /got undefined/);
      expect(() => m2s(null)).to.throw(TypeError, /got null/);
      expect(() => m2s({ schema: undefined })).to.throw(TypeError);
    });

    it('documents discriminator models', () => {
      const jobSchema = new Schema({ title: { type: String, required: true } }, { timestamps: true });
      const Job = model(jobSchema);
      const FooJob = Job.discriminator(`FooJob${modelCounter}`, new Schema({ foo: { type: String, required: true } }));
      const base = m2s(Job);
      const foo = m2s(FooJob);
      expect(base.required).to.deep.equal(['title']);
      expect(foo.title).to.equal(FooJob.modelName);
      expect(foo.properties).to.include.keys('title', 'foo', '__t', 'createdAt');
      expect(foo.required).to.include.members(['title', 'foo']);
    });
  });

  describe('upstream #57: works without a compiled model (Next.js / browser)', () => {
    it('accepts a bare Schema', () => {
      const out = m2s(new Schema({ name: { type: String, required: true } }));
      expect(out.title).to.equal(undefined);
      expect(out.required).to.deep.equal(['name']);
    });

    it('accepts a document instance, which exposes .schema', () => {
      const Cat = model(new Schema({ name: String, owner: Types.ObjectId }));
      const out = m2s(new Cat());
      expect(out.properties.owner).to.deep.equal({ type: 'string' });
    });
  });

  describe('upstream #49: { type: { type: String } } is a field named "type"', () => {
    it('keeps every sibling property', () => {
      const out = m2s(new Schema({ address: { type: { type: String }, postalCode: String } }));
      expect(out.properties.address.type).to.equal('object');
      expect(out.properties.address.properties).to.deep.equal({ type: { type: 'string' }, postalCode: { type: 'string' } });
    });
  });

  describe('upstream #47: Array constructor as the type', () => {
    it('handles `field: Array` and `{ type: Array }`', () => {
      const out = m2s(new Schema({ movies: Array, other: { type: Array }, empty: [] }));
      for (const key of ['movies', 'other', 'empty']) {
        expect(out.properties[key], key).to.deep.equal({ type: 'array', items: { type: 'object', properties: {} } });
      }
    });
  });

  describe('upstream #44: omitting nested fields', () => {
    it('omits a dotted path inside a subdocument', () => {
      const User = model(new Schema({
        name: String,
        address: {
          default: {},
          required: true,
          type: new Schema({ country: { title: 'Country', type: String }, city: String }),
        },
      }));
      const out = m2s(User, { props: ['title'], omitFields: ['address.country'] });
      expect(out.properties.address.properties).to.not.have.property('country');
      expect(out.properties.address.properties).to.have.property('city');
      expect(out.required).to.deep.equal(['address']);
    });

    it('omits a dotted path inside a plain nested object and a document array', () => {
      const out = m2s(new Schema({ a: { b: String, c: String }, list: [{ secret: String, shown: String }] }), {
        omitFields: ['a.b', 'list.secret'],
      });
      expect(out.properties.a.properties).to.have.keys('c');
      expect(out.properties.list.items!.properties).to.have.keys('_id', 'shown');
    });

    it('a dotted path does not omit same-named fields elsewhere', () => {
      const out = m2s(new Schema({ a: { b: String }, b: String }), { omitFields: ['a.b'] });
      expect(out.properties.b).to.deep.equal({ type: 'string' });
    });
  });

  describe('upstream #27: `require` is not `required`', () => {
    it('mongoose ignores `require`, so the field is not required; it can still be copied as a meta prop', () => {
      const out = m2s(new Schema({ username: { type: String, require: true } } as any), { props: ['require'] });
      expect(out.required).to.equal(undefined);
      expect(out.properties.username).to.deep.equal({ type: 'string', require: true });
    });
  });

  describe('declared id fields are kept (found dogfooding in creative-studio)', () => {
    it('keeps an id path the schema declares, including its required flag', () => {
      const out = m2s(new Schema({ id: { type: String, required: true }, name: String }, { _id: false }));
      expect(out.properties.id).to.deep.equal({ type: 'string' });
      expect(out.required).to.deep.equal(['id']);
    });

    it("still leaves out Mongoose's own id virtual, and __v", () => {
      const Model = mongoose.model(`InternalsModel${++modelCounter}`, new Schema({ name: String }));
      const out = m2s(Model);
      expect(out.properties).to.not.have.any.keys('id', '__v');
    });

    it('omitFields can still drop a declared id', () => {
      const out = m2s(new Schema({ id: String, name: String }), { omitFields: ['id'] });
      expect(out.properties).to.not.have.property('id');
    });
  });

  describe('upstream #19: excluding _id', () => {
    it('omitFields: ["_id"] removes _id everywhere', () => {
      const out = m2s(new Schema({ sub: new Schema({ a: String }), list: [{ b: String }] }), { omitFields: ['_id'] });
      expect(out.properties).to.not.have.property('_id');
      expect(out.properties.sub.properties).to.not.have.property('_id');
      expect(out.properties.list.items!.properties).to.not.have.property('_id');
    });
  });

  describe('upstream #18: typeKey', () => {
    it('honours a custom typeKey', () => {
      const schema = new Schema({
        name: { $type: String, required: true },
        // with typeKey '$type', `type` is an ordinary nested field
        shape: { type: { $type: String }, sides: Number },
      }, { typeKey: '$type' } as any);
      const out = m2s(schema);
      expect(out.properties.name).to.deep.equal({ type: 'string' });
      expect(out.required).to.deep.equal(['name']);
      expect(out.properties.shape.properties).to.deep.equal({ type: { type: 'string' }, sides: { type: 'number' } });
    });
  });

  describe('required forms', () => {
    it('treats [true, message] as required and a function as not statically required', () => {
      const out = m2s(new Schema({
        a: { type: String, required: [true, 'a is required'] },
        b: { type: String, required() {
          return true;
        } },
        c: { type: String, required: false },
      }));
      expect(out.required).to.deep.equal(['a']);
    });
  });

  it(`runs against mongoose ${major}`, () => {
    expect(major).to.be.within(6, 9);
  });
});
