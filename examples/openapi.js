// Build an OpenAPI 3.1 document from Mongoose models.
//   npm run build && node examples/openapi.js
const mongoose = require('mongoose');
const m2s = require('../dist');

const User = mongoose.model('User', new mongoose.Schema({
  email: { type: String, required: true, description: 'Login email' },
  role: { type: String, enum: ['admin', 'member'], default: 'member' },
}, { timestamps: true }));

const Post = mongoose.model('Post', new mongoose.Schema({
  title: { type: String, required: true },
  author: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  tags: { type: [String], enum: ['news', 'howto'] },
  comments: [{ body: { type: String, required: true }, at: Date }],
}));

const schemas = {};
for (const model of [User, Post]) {
  // `title` is the model name; components are keyed by it already.
  const { title, ...schema } = m2s(model, { props: ['default'], refs: true });
  schemas[title] = schema;
}

const doc = {
  openapi: '3.1.0',
  info: { title: 'Example', version: '1.0.0' },
  paths: {
    '/posts/{id}': {
      get: {
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { 200: { description: 'A post', content: { 'application/json': { schema: { $ref: '#/components/schemas/Post' } } } } },
      },
    },
  },
  components: { schemas },
};

console.log(JSON.stringify(doc, null, 2));
