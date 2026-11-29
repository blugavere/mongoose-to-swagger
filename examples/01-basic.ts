/**
 * 01 — Basic: turn a Mongoose model into a schema object.
 *
 *   npx tsx examples/01-basic.ts
 *
 * Prints the schema for a Cat model. `m2s` accepts a model, a schema, or `{ schema, modelName }`.
 */
import mongoose, { Schema } from 'mongoose';
import m2s from 'mongoose-to-swagger';

const Cat = mongoose.model('Cat', new Schema({
  name: { type: String, required: true, description: 'What the cat answers to' },
  color: { type: String, enum: ['black', 'tabby', 'white'] },
  birthday: Date,
  owner: { type: Schema.Types.ObjectId, ref: 'Owner' },
  vaccinations: [{ name: { type: String, required: true }, on: Date }],
}));

const schema = m2s(Cat);

console.log(JSON.stringify(schema, null, 2));
