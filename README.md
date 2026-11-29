[![NPM version][npm-image]][npm-url] [![CI][ci-image]][ci-url]

# mongoose-to-swagger

Convert [Mongoose](https://mongoosejs.com/) models and schemas into [OpenAPI](https://www.openapis.org/) / Swagger schema objects.

- Works with **Mongoose 6, 7, 8 and 9**, tested against each on every change.
- Output is valid in **Swagger 2.0, OpenAPI 3.0 and OpenAPI 3.1** documents.
- No runtime dependencies. It reads the schema you pass in, so it uses your own copy of Mongoose.

## Installation

```sh
npm install mongoose-to-swagger
```

## Usage

```js
const mongoose = require('mongoose');
const m2s = require('mongoose-to-swagger');

const Cat = mongoose.model('Cat', new mongoose.Schema({
  name: { type: String, required: true, description: 'Name of the cat' },
  color: { type: String, enum: ['black', 'tabby', 'white'] },
  owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  vaccinations: [{ name: { type: String, required: true }, on: Date }],
}));

const schema = m2s(Cat);
```

```json
{
  "title": "Cat",
  "type": "object",
  "required": ["name"],
  "properties": {
    "name": { "type": "string", "description": "Name of the cat" },
    "color": { "type": "string", "enum": ["black", "tabby", "white"] },
    "owner": { "type": "string" },
    "vaccinations": {
      "type": "array",
      "items": {
        "type": "object",
        "properties": {
          "name": { "type": "string" },
          "on": { "type": "string", "format": "date-time" },
          "_id": { "type": "string" }
        },
        "required": ["name"]
      }
    },
    "_id": { "type": "string" }
  }
}
```

`m2s` accepts a model, a schema (`m2s(schema)`, useful where models aren't compiled, e.g. in the browser), or `{ schema, modelName }`. Anything else throws a `TypeError` that says what it got.

ESM and TypeScript work too:

```ts
import m2s from 'mongoose-to-swagger';           // ESM / esModuleInterop
import m2s = require('mongoose-to-swagger');     // TypeScript, CommonJS
const options: m2s.Options = { props: ['default'] };
```

### Building an OpenAPI document

The result is a schema object; put it wherever your document keeps schemas. The model name is the `title`:

```js
const { title, ...schema } = m2s(Cat, { refs: true });
doc.components.schemas[title] = schema;            // OpenAPI 3.x
// doc.definitions[title] = m2s(Cat, { refs: '#/definitions/' });   // Swagger 2.0
```

## Examples

[`examples/`](examples) has one runnable file per use case. Each one prints its output, apart from the live Swagger UI server:

- [basic model](examples/01-basic.ts)
- [options](examples/02-options.ts)
- [a full OpenAPI 3.1 document with `$ref`s](examples/03-openapi-document.ts)
- [validators and nullable fields](examples/04-validation-and-null.ts)
- [Express + Swagger UI](examples/05-express-swagger-ui.ts): `npm run demo` → http://localhost:3000

See the [examples README](examples/README.md) for how to run each one.

## Options

```js
m2s(Model, {
  props: ['default', 'example'],    // extra meta props to copy (default: none)
  omitFields: ['_id', 'address.country'],
  omitMongooseInternals: true,      // drop the __v version key (default: true)
  refs: false,                      // emit $ref for ObjectId refs (default: false)
  openapi: '3.1',                   // how to write nullable fields (default: not emitted)
  nullable: 'optional',             // which fields are nullable (default: 'default-null')
  virtuals: 'auto',                 // include virtuals Mongoose serializes (default: 'auto')
});
```

| Option | Default | |
|---|---|---|
| `props` | `[]` | Extra options to copy from a path onto its schema. `description`, `enum` and `required` are always extracted. A `null` value is kept (`default: null`); functions (`default: Date.now`) are skipped. Structural keys (`type`, `items`, `properties`, …) are never overwritten. |
| `omitFields` | `[]` | A bare name (`'_id'`) is omitted at every depth. A dotted path (`'address.country'`) omits only that field, including inside subdocuments and document arrays. |
| `omitMongooseInternals` | `true` | Omits `__v`, the version key Mongoose adds. An `id` field your schema declares is always kept. Mongoose's own `id` virtual only appears when the schema serializes virtuals (see `virtuals`). |
| `openapi` | unset | The spec dialect for nullable fields (`default: null`): `'2.0'` → `x-nullable: true`, `'3.0'` → `nullable: true`, `'3.1'` → `type: ['string', 'null']` (and `null` joins an `enum`). Unset: nullability is not emitted, as in 1.x. |
| `nullable` | `'default-null'` | Which fields are nullable when `openapi` is set: fields with `default: null`, or `'optional'` for every field that isn't required. Mongoose stores `null` for any optional path, so `'optional'` is the accurate choice for documents read back from the database. Array elements are never marked. |
| `virtuals` | `'auto'` | With `toJSON: { virtuals: true }` on a schema, Mongoose puts `id` and other virtuals in the JSON, so they're documented (`id` as a read-only string, others as `{ readOnly: true }`). `false` never includes them. Populate virtuals are skipped. |
| `refs` | `false` | `true` turns `{ type: ObjectId, ref: 'User' }` into `{ $ref: '#/components/schemas/User' }`; a string sets the prefix (e.g. `'#/definitions/'`). Off by default because an unpopulated ref is a string id. |

## Type mapping

| Mongoose | Schema |
|---|---|
| `String`, `ObjectId`, `Buffer` | `{ type: 'string' }` |
| `UUID` | `{ type: 'string', format: 'uuid' }` |
| `Date` | `{ type: 'string', format: 'date-time' }` |
| `Number`, `Decimal128` | `{ type: 'number' }` |
| `Double` | `{ type: 'number', format: 'double' }` |
| `Int32` | `{ type: 'integer', format: 'int32' }` |
| `BigInt` | `{ type: 'integer', format: 'int64' }` |
| `Boolean` | `{ type: 'boolean' }` |
| `Mixed`, `{}`, `Object` | `{ type: 'object', properties: {} }` |
| `[T]`, `Array` | `{ type: 'array', items: T }`; an `enum` on the array goes on `items` |
| Subdocument / nested object | `{ type: 'object', properties, required }` |
| `Map` (`of: T`) | `{ type: 'object', additionalProperties: T }` |
| `Union` (Mongoose 9) | `{ anyOf: [...] }` |
| Custom SchemaType | `{}` (any) |

Validators with a JSON Schema equivalent carry over: `min`/`max` → `minimum`/`maximum` (numbers), `minlength`/`maxlength` → `minLength`/`maxLength`, and `match` → `pattern` (skipped for `i`/`m`/`s`/`y` regexes, which a JSON Schema pattern can't express). Custom `validate` functions can't be carried over.

`required: true` and `required: [true, 'message']` are required. A `required` function is conditional, so it is not. A plain nested object is required when any of its fields is, because Mongoose validates those fields on every save. Recursive schemas stop at the point of recursion with `{ type: 'object' }`.

### Known limitations

- **Serialization is not modeled.** The schema describes the fields. By default, `Decimal128` serializes to `{ "$numberDecimal": "…" }` and `Buffer` to `{ "type": "Buffer", "data": [...] }`, and on Mongoose 6–8 `UUID` serializes as a Buffer. Most APIs transform these values before sending them. If yours doesn't, override those properties.
- **Virtuals are included only when Mongoose serializes them** (`toJSON: { virtuals: true }`). Their types aren't known statically, except `id`.
- `discriminator` models are documented one at a time: `m2s(FooJob)` includes the base fields and the discriminator key.

## Migrating from 1.x

2.0 reads Mongoose's compiled SchemaTypes instead of the raw schema definition. That fixed a set of bugs, and some output changed:

- ObjectId, UUID and Buffer fields no longer come out as `schemaobjectid`/`schemauuid`/`buffer` on Mongoose 8 and 9.
- Inline document arrays (`[{ body: String }]`) now include the `_id` Mongoose adds.
- Plain nested objects now carry their own `required` list, and are required when one of their fields is.
- An `enum` on an array moved from the array to `items`.
- Empty `required: []` arrays are no longer emitted.
- The `bson` import is gone, and Node 18+ is required.

See the [changelog](CHANGELOG.md) for the full list.

## Contributing

```sh
npm install
npm test                    # Mongoose 9
npm run test:matrix         # Mongoose 6, 7, 8 and 9
npm run lint && npm run typecheck
npm run build && npm run test:package   # pack, install and use the tarball
npm run demo                # live demo in Swagger UI on :3000
```

`MONGOOSE_VERSION=6 npm test` runs the suite against one major. The suite includes a regression test for every reported issue, validation against Swagger 2.0 and OpenAPI 3.0/3.1, a same-output check across Mongoose 6–9, and a round-trip property test: random documents generated from the schema must be accepted by Mongoose, and their JSON must validate against the schema.

## License

MIT © [Ben Lugavere](https://benlugavere.com/)

[npm-image]: https://img.shields.io/npm/v/mongoose-to-swagger.svg
[npm-url]: https://npmjs.org/package/mongoose-to-swagger
[ci-image]: https://github.com/blugavere/mongoose-to-swagger/actions/workflows/ci.yml/badge.svg
[ci-url]: https://github.com/blugavere/mongoose-to-swagger/actions/workflows/ci.yml
