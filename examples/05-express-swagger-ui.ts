/**
 * 05 — Express + Swagger UI: a live API that documents its Mongoose models and serves them in Swagger UI.
 *
 *   npm run demo          (or: npx tsx examples/05-express-swagger-ui.ts)
 *   open http://localhost:3000
 *
 * Routes:
 *   /              Swagger UI (examples/swagger-ui.html), with a picker for both documents
 *   /openapi.json  OpenAPI 3.1  (refs: true,              openapi: '3.1')
 *   /swagger       Swagger 2.0  (refs: '#/definitions/', openapi: '2.0')
 *   /cats          sample data that matches the published schema
 */
import path from 'path';
import express from 'express';
import mongoose, { Schema } from 'mongoose';
import m2s, { type Options } from 'mongoose-to-swagger';

const Paw = new Schema({
  numToes: {
    type: Number,
    required: true,
  },
});

const schema = new Schema({
  name: {
    type: String,
    required: true,
    description: 'What the cat answers to (sometimes)',
  },
  color: {
    type: String,
    required: true,
    enum: ['black', 'white', 'tabby', 'calico', 'ginger'],
  },
  hasTail: {
    type: Boolean,
  },
  paws: {
    type: [Paw],
    required: true,
  },
  mealPreferences: {
    type: Map,
    of: String,
  },
  price: {
    type: mongoose.Types.Decimal128,
  },
  // 2.0: validators carry over, refs can become $ref, and nullable fields are marked
  lives: { type: Number, min: 0, max: 9, default: 9 },
  owner: { type: Schema.Types.ObjectId, ref: 'Owner' },
  tags: { type: [String], enum: ['indoor', 'outdoor', 'lap-cat'] },
  microchip: { type: String, match: /^[0-9]{15}$/, default: null },
}, { timestamps: true });

const Owner = mongoose.model('Owner', new Schema({
  name: { type: String, required: true },
  email: { type: String, required: true, lowercase: true },
}));
const Cat = mongoose.model('Cat', schema);

const cats = [
  {
    _id: '65a0c0ffee0000000000c001',
    name: 'Mittens',
    color: 'tabby',
    hasTail: true,
    paws: [{ numToes: 5 }, { numToes: 5 }, { numToes: 4 }, { numToes: 4 }],
    mealPreferences: { breakfast: 'tuna', dinner: 'chicken' },
    lives: 7,
    // populated, as `refs: true` documents it (an unpopulated ref would be a plain id string)
    owner: { _id: '65a0c0ffee0000000000a001', name: 'Ben', email: 'ben@example.com' },
    tags: ['indoor', 'lap-cat'],
    microchip: null,
  },
];

/** Strip `title` off a model schema; documents key their schemas by name already. */
const component = (model: any, options: Options = {}) => {
  const { title, ...rest } = m2s(model, { props: ['default'], ...options });
  return [title as string, rest] as const;
};

export const swagger = {
  swagger: '2.0',
  info: { title: 'Cats (Swagger 2.0)', version: '1.0.0' },
  produces: ['application/json'],
  tags: [{ name: 'Cats' }],
  paths: {
    '/cats': {
      get: {
        tags: ['Cats'],
        summary: 'All cats',
        parameters: [],
        responses: { 200: { description: 'All Cats', schema: { type: 'array', items: { $ref: '#/definitions/Cat' } } } },
      },
    },
  },
  definitions: Object.fromEntries([
    component(Cat, { refs: '#/definitions/', openapi: '2.0' }),
    component(Owner, { openapi: '2.0' }),
  ]),
};

export const openapi = {
  openapi: '3.1.0',
  info: { title: 'Cats (OpenAPI 3.1)', version: '1.0.0' },
  tags: [{ name: 'Cats' }],
  paths: {
    '/cats': {
      get: {
        tags: ['Cats'],
        summary: 'All cats',
        responses: {
          200: {
            description: 'All Cats',
            content: { 'application/json': { schema: { type: 'array', items: { $ref: '#/components/schemas/Cat' } } } },
          },
        },
      },
    },
  },
  components: {
    schemas: Object.fromEntries([
      component(Cat, { refs: true, openapi: '3.1' }),
      component(Owner, { openapi: '3.1' }),
    ]),
  },
};

export const app = express();
app.get('/cats', (_req, res) => {
  res.json(cats);
});
app.get('/swagger', (_req, res) => {
  res.json(swagger);
});
app.get('/openapi.json', (_req, res) => {
  res.json(openapi);
});
// Swagger UI's static assets, straight from the swagger-ui-dist package
app.use('/swagger-ui', express.static(path.dirname(require.resolve('swagger-ui-dist/package.json'))));
app.get('/', (_req, res) => {
  res.sendFile(path.join(__dirname, 'swagger-ui.html'));
});

if (require.main === module) {
  const port = Number(process.env.PORT ?? 3000);
  app.listen(port, () => console.log(`Cats demo on http://localhost:${port}`));
}
