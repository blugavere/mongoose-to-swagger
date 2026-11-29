/**
 * The same schema definition must produce the same output on every supported Mongoose
 * major. Loads mongoose 6, 7, 8 and 9 side by side (independent of MONGOOSE_VERSION) and
 * compares the conversions of a shared definition.
 */
import { expect } from 'chai';
import m2s = require('../lib');

/* eslint-disable @typescript-eslint/no-require-imports */
const instances: Record<string, any> = {
  6: require('mongoose6'),
  7: require('mongoose7'),
  8: require('mongoose8'),
  9: require('mongoose'),
};
/* eslint-enable @typescript-eslint/no-require-imports */

/** Definition built from a given mongoose instance, using only types all four majors share. */
const definition = (mongoose: any) => {
  const { Schema } = mongoose;
  const T = Schema.Types;
  const Address = new Schema({ street: { type: String, required: true }, city: String });
  return new Schema({
    name: { type: String, required: true, description: 'Display name' },
    status: { type: String, enum: ['draft', 'live'] },
    level: { type: Number, enum: [1, 2, 3] },
    score: Number,
    price: T.Decimal128,
    active: Boolean,
    createdOn: Date,
    blob: Buffer,
    owner: { type: T.ObjectId, ref: 'User' },
    uuid: T.UUID,
    tags: [String],
    flags: { type: [String], enum: ['a', 'b'] },
    matrix: [[Number]],
    refs: [{ type: T.ObjectId, ref: 'User' }],
    anything: T.Mixed,
    loose: {},
    arr: Array,
    address: Address,
    lines: [{ sku: { type: String, required: true }, qty: Number }],
    addresses: [Address],
    meta: { views: Number, nested: { deep: { type: String, required: true } } },
    counters: { type: Map, of: Number },
    book: { type: Map, of: Address },
    shape: { type: { type: String }, sides: Number },
    requiredMsg: { type: String, required: [true, 'msg'] },
    conditional: { type: String, required: () => true },
  }, { timestamps: true });
};

describe('cross-version consistency (mongoose 6, 7, 8 and 9 in one process)', () => {
  for (const options of [{}, { refs: true }, { props: ['default'], omitFields: ['_id'] }]) {
    it(`identical output for ${JSON.stringify(options)}`, () => {
      const outputs = Object.fromEntries(
        Object.entries(instances).map(([major, mongoose]) => [major, m2s(definition(mongoose), options)]),
      );
      for (const major of ['6', '7', '8']) {
        expect(outputs[major], `mongoose ${major} vs 9`).to.deep.equal(outputs['9']);
      }
    });
  }

  it('versions are really different packages', () => {
    const versions = Object.values(instances).map(m => m.version.split('.')[0]);
    expect(versions).to.deep.equal(['6', '7', '8', '9']);
  });

  it('pins the expected output', () => {
    const out = m2s(definition(instances[9]));
    expect(out.required).to.deep.equal(['name', 'meta', 'requiredMsg']);
    expect(out.properties).to.deep.equal({
      name: { type: 'string', description: 'Display name' },
      status: { type: 'string', enum: ['draft', 'live'] },
      level: { type: 'number', enum: [1, 2, 3] },
      score: { type: 'number' },
      price: { type: 'number' },
      active: { type: 'boolean' },
      createdOn: { type: 'string', format: 'date-time' },
      blob: { type: 'string' },
      owner: { type: 'string' },
      uuid: { type: 'string', format: 'uuid' },
      tags: { type: 'array', items: { type: 'string' } },
      flags: { type: 'array', items: { type: 'string', enum: ['a', 'b'] } },
      matrix: { type: 'array', items: { type: 'array', items: { type: 'number' } } },
      refs: { type: 'array', items: { type: 'string' } },
      anything: { type: 'object', properties: {} },
      loose: { type: 'object', properties: {} },
      arr: { type: 'array', items: { type: 'object', properties: {} } },
      address: {
        type: 'object',
        properties: { street: { type: 'string' }, city: { type: 'string' }, _id: { type: 'string' } },
        required: ['street'],
      },
      lines: {
        type: 'array',
        items: {
          type: 'object',
          properties: { sku: { type: 'string' }, qty: { type: 'number' }, _id: { type: 'string' } },
          required: ['sku'],
        },
      },
      addresses: {
        type: 'array',
        items: {
          type: 'object',
          properties: { street: { type: 'string' }, city: { type: 'string' }, _id: { type: 'string' } },
          required: ['street'],
        },
      },
      meta: {
        type: 'object',
        properties: {
          views: { type: 'number' },
          nested: { type: 'object', properties: { deep: { type: 'string' } }, required: ['deep'] },
        },
        required: ['nested'],
      },
      counters: { type: 'object', additionalProperties: { type: 'number' } },
      book: {
        type: 'object',
        additionalProperties: {
          type: 'object',
          properties: { street: { type: 'string' }, city: { type: 'string' }, _id: { type: 'string' } },
          required: ['street'],
        },
      },
      shape: { type: 'object', properties: { type: { type: 'string' }, sides: { type: 'number' } } },
      requiredMsg: { type: 'string' },
      conditional: { type: 'string' },
      _id: { type: 'string' },
      createdAt: { type: 'string', format: 'date-time' },
      updatedAt: { type: 'string', format: 'date-time' },
    });
  });
});
