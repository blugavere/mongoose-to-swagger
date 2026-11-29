/**
 * A kitchen-sink schema that uses every type and shape the converter supports on the
 * mongoose version under test. Shared by the OpenAPI validation and round-trip tests.
 */
import mongoose, { Schema, major } from './mongoose';

const Types: any = Schema.Types;

export interface KitchenSinkOptions {
  /** Leave out types whose default JSON serialization is not what the schema describes. */
  serializableOnly?: boolean;
  /** Include a Union path (Mongoose 9+; Swagger 2.0 has no anyOf). */
  union?: boolean;
}

export const kitchenSinkDefinition = ({ serializableOnly = false, union = true }: KitchenSinkOptions = {}): Record<string, unknown> => {
  const Address = new Schema({
    street: { type: String, required: true },
    city: String,
    geo: { lat: Number, lng: Number },
  });
  const LineItem = new Schema({
    sku: { type: String, required: true, description: 'Stock keeping unit' },
    qty: { type: Number, min: 1, required: true },
    tags: [String],
  });

  const definition: Record<string, unknown> = {
    name: { type: String, required: true, description: 'Display name' },
    status: { type: String, enum: ['draft', 'live', 'archived'], default: 'draft' },
    priority: { type: Number, enum: [1, 2, 3] },
    score: Number,
    active: Boolean,
    createdOn: Date,
    owner: { type: Types.ObjectId, ref: 'User' },
    tags: [String],
    flags: { type: [String], enum: ['a', 'b', 'c'] },
    matrix: [[Number]],
    anything: Types.Mixed,
    loose: {},
    address: Address,
    lines: [LineItem],
    inline: [{ label: String, done: { type: Boolean, required: true } }],
    meta: { views: Number, nested: { deep: { type: String, required: true } } },
    counters: { type: Map, of: Number },
    addressBook: { type: Map, of: Address },
    shape: { type: { type: String }, sides: Number },
  };

  if (Types.UUID && (major >= 9 || !serializableOnly)) {
    definition.uuid = Types.UUID; // Mongoose 6–8 serialize UUIDs as Buffers by default
  }

  if (Types.Double) {
    definition.ratio = Types.Double;
  }

  if (Types.Int32) {
    definition.count32 = Types.Int32;
  }

  if (!serializableOnly) {
    definition.price = Types.Decimal128; // JSON: { $numberDecimal: '…' }
    definition.blob = Buffer; // JSON: { type: 'Buffer', data: [...] }
    if (Types.BigInt) {
      definition.big = Types.BigInt; // JSON.stringify throws on BigInt
    }
  }

  if (union && Types.Union) {
    definition.either = { type: Types.Union, of: [String, Number] };
  }

  return definition;
};

let counter = 0;

export const kitchenSinkModel = (options?: KitchenSinkOptions) =>
  mongoose.model(`KitchenSink${++counter}`, new Schema(kitchenSinkDefinition(options) as any, { timestamps: true }));
