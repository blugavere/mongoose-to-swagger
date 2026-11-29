/**
 * 04 — Validation and null: carry validators over, and describe nullable fields.
 *
 *   npx tsx examples/04-validation-and-null.ts
 *
 * - min/max, minlength/maxlength and match become minimum/maximum, minLength/maxLength and pattern.
 * - Nullable fields are written in the target spec's own dialect, set with `openapi`.
 *   `nullable: 'default-null'` (the default) marks fields with `default: null`;
 *   `nullable: 'optional'` marks every field that isn't required, since Mongoose stores null for any of them.
 */
import { Schema } from 'mongoose';
import m2s from 'mongoose-to-swagger';

const Review = new Schema({
  rating: { type: Number, min: 1, max: 5, required: true },
  title: { type: String, minlength: 3, maxlength: 120, required: true },
  slug: { type: String, match: /^[a-z0-9-]+$/ },
  editedAt: { type: Date, default: null },
  body: String,
});

const output = {
  // Swagger 2.0: x-nullable
  'openapi 2.0': m2s(Review, { openapi: '2.0' }).properties,
  // OpenAPI 3.0: nullable: true
  'openapi 3.0': m2s(Review, { openapi: '3.0' }).properties,
  // OpenAPI 3.1: type: [..., 'null']
  'openapi 3.1': m2s(Review, { openapi: '3.1' }).properties,
  // every optional field nullable
  'openapi 3.1, nullable optional': m2s(Review, { openapi: '3.1', nullable: 'optional' }).properties,
};

console.log(JSON.stringify(output, null, 2));
