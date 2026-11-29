/**
 * 02 — Options: control which fields and metadata end up in the schema.
 *
 *   npx tsx examples/02-options.ts
 *
 * Prints one schema per option, keyed by what it shows.
 */
import { Schema } from 'mongoose';
import m2s from 'mongoose-to-swagger';

const User = new Schema({
  email: { type: String, required: true, description: 'Login email', example: 'ada@example.com' },
  passwordHash: String,
  plan: { type: String, enum: ['free', 'pro'], default: 'free' },
  address: new Schema({ street: String, city: String, country: String }),
}, { timestamps: true });

const output = {
  // `description`, `enum` and `required` are always extracted. Whitelist anything else.
  props: m2s(User, { props: ['example', 'default'] }),

  // A bare name is omitted at every depth; a dotted path omits just that field.
  omitFields: m2s(User, { omitFields: ['passwordHash', 'address.country', '_id'] }),

  // `__v` (Mongoose's version key) is omitted by default; keep it with omitMongooseInternals: false.
  // An `id` field you declare yourself is always kept.
  // (`__v` is added when a schema is compiled into a model, so it shows up on models.)
  omitMongooseInternals: m2s({ schema: User.clone().add({ __v: Number }), modelName: 'User' }, { omitMongooseInternals: false }),
};

console.log(JSON.stringify(output, null, 2));
