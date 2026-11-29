/**
 * 03 — OpenAPI document: several models, linked with $ref, in a complete OpenAPI 3.1 document.
 *
 *   npx tsx examples/03-openapi-document.ts
 *
 * `refs: true` turns `{ type: ObjectId, ref: 'User' }` into `{ $ref: '#/components/schemas/User' }`,
 * which describes the populated shape. Leave it off when your API returns plain ids.
 */
import mongoose, { Schema } from 'mongoose';
import m2s from 'mongoose-to-swagger';

const User = mongoose.model('User', new Schema({
  email: { type: String, required: true },
  role: { type: String, enum: ['admin', 'member'], default: 'member' },
}));

const Post = mongoose.model('Post', new Schema({
  title: { type: String, required: true },
  author: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  tags: { type: [String], enum: ['news', 'howto'] },
  comments: [{ body: { type: String, required: true }, author: { type: Schema.Types.ObjectId, ref: 'User' } }],
}, { timestamps: true }));

// Each result's `title` is the model name; components are keyed by it already.
const schemas: Record<string, unknown> = {};
for (const model of [User, Post]) {
  const { title, ...schema } = m2s(model, { refs: true, openapi: '3.1' });
  schemas[title!] = schema;
}

const doc = {
  openapi: '3.1.0',
  info: { title: 'Blog API', version: '1.0.0' },
  paths: {
    '/posts/{id}': {
      get: {
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          200: { description: 'A post', content: { 'application/json': { schema: { $ref: '#/components/schemas/Post' } } } },
        },
      },
    },
  },
  components: { schemas },
};

console.log(JSON.stringify(doc, null, 2));
