# Changelog

## 2.0.0 (unreleased)

The converter now walks Mongoose's compiled SchemaTypes (`schema.paths`) instead of the raw schema definition. Output is identical across Mongoose 6, 7, 8 and 9.

### Fixed

- ObjectId fields came out as `type: "schemaobjectid"` on Mongoose 8 and 9 (fork #3, fork PR #5).
- UUID came out as `"schemauuid"`; it is now `string` with `format: uuid` (fork #3).
- Buffer came out as `"buffer"`; it is now `string` (fork PR #5).
- Arrays declared as SchemaType instances, such as `schema.pick()` results, crashed with `Cannot read properties of undefined (reading '0')` (upstream PR #62). Mongoose 9 renamed the field that fix relied on, so it is handled both ways.
- `field: Array` crashed (upstream #47).
- A field named `description`, `enum` or `required` was read as schema metadata, which leaked `function String()` into the output (upstream #36, upstream PR #51).
- Empty `required: []` arrays failed OpenAPI validation (upstream PR #50).
- `{ type: { type: String }, postalCode: String }` lost every sibling property (upstream #49).
- A custom `typeKey` was ignored (upstream #18).
- `Maximum call stack size exceeded` on recursive schemas (upstream #64).
- `default: null` was dropped when `default` was whitelisted (upstream #61).
- Passing something that is not a model, such as a module exporting several models, failed with `Cannot read properties of undefined (reading 'tree')`. It now throws a `TypeError` that says what was passed (upstream #58, fork #2).
- Required fields inside plain nested objects were silently dropped.
- `required: [true, 'message']` was not treated as required.

### Added

- Validators with a JSON Schema equivalent: `min`/`max` → `minimum`/`maximum`, `minlength`/`maxlength` → `minLength`/`maxLength`, `match` → `pattern`.
- `openapi` option ('2.0' | '3.0' | '3.1') to mark `default: null` fields nullable, in each spec's own dialect.
- `nullable: 'optional'` marks every non-required field nullable, because Mongoose stores `null` for any optional path. The default, `'default-null'`, only marks `default: null` fields.
- `virtuals: 'auto'` (default): when a schema sets `toJSON: { virtuals: true }`, `id` and other serialized virtuals are documented, per schema level.
- `omitFields` accepts dotted paths (`'address.country'`) that reach into nested objects, subdocuments and document arrays (upstream #44).
- `refs` option: emit `$ref` for ObjectId refs, with a configurable prefix (upstream #63).
- A schema can be passed directly: `m2s(schema)`. Models are no longer required, for example in the browser or Next.js (upstream #57).
- `Int32`, `Double`, `BigInt` (integer/int64) and Mongoose 9 `Union` (`anyOf`).
- `enum` accepts the `{ values, message }` form and TypeScript enum objects.
- An `enum` on an array now goes on `items` (fork PR #4).
- Exported TypeScript types: `Options`, `SchemaObject`, `ModelSchema` and `Field`.
- `.default` export for ESM interop.

### Changed (breaking)

- An `id` field the schema declares is kept. 1.x dropped it whenever `omitMongooseInternals` was on, which is the default. `omitMongooseInternals` now only omits `__v`; Mongoose's own `id` virtual is still left out unless the schema serializes virtuals. This is the one assertion in the original 1.x tests that changed.
- The model's root schema has `type: 'object'`. Without it, a `$ref` to the model accepted any non-object value.
- Inline document arrays (`[{ body: String }]`) include the `_id` that Mongoose adds to each element.
- Plain nested objects carry their own `required` list, and are required on their parent when any of their fields is.
- An `enum` on an array is on `items` instead of on the array.
- Requires Node 18+.
- The `bson` import is removed. The package has no runtime dependencies.

### Dogfooding

I converted 98 Mongoose models from 11 production repos (Mongoose 8.6 to 9.13; 963 schema paths). Each repo's spec validates as both OpenAPI 3.0 and 3.1.

- **1.5.1** produces invalid output for models in 8 of the 11 repos: mongoose-internal type names (`schemaobjectid`, `buffer`) or empty `required: []` arrays.
- **Round trip:** documents generated from each schema must pass Mongoose validation, and their JSON must match the schema.
  - Before the three additions above, 23 models failed this check.
  - After them, 2 fail, and both use a construct a schema can't express: a `Buffer` field, and a custom `validate` function.

### End-to-end

`npm link`ed into four repos (poe-local-analytics, slop-detector, family-relocation and the combatstrips content-api). Each repo resolves the package through its own `node_modules`, builds an OpenAPI 3.1 document from its models, and validates its real stored documents against that document.

- 14,345 stored documents match.
- poe-local-analytics also served the document from its running Express 5 API. Its typecheck and 51 tests pass, and the API still works after esbuild bundles the package into its single-file build.
- One stored `character: null` exposed the need for `nullable: 'optional'`.

### Tooling

- TypeScript 6, Mocha 11, ESLint 10 and c8. The tsconfig uses `node16` module resolution and lists `types` explicitly, so it also works under TypeScript 7.
- GitHub Actions runs Node 20, 22, 24 and 26 (the current LTS) against Mongoose 6, 7, 8 and 9.
- New tests:
  - a regression test per issue
  - Swagger 2.0, OpenAPI 3.0 and 3.1 validation
  - a cross-version output check
  - a round-trip property test against real Mongoose documents
  - a packed-tarball smoke test (CJS, ESM and TypeScript)
- `examples/` is reorganized into one runnable file per use case (see `examples/README.md`): basic model, options, a full OpenAPI 3.1 document, validators and nullable fields, and the live Express + Swagger UI demo (`npm run demo`).
  - The demo moved from `examples/demo` and is rebuilt on Express 5, Mongoose 9 and Swagger UI 5. Swagger UI now comes from `swagger-ui-dist` instead of a vendored 2017 copy, which supersedes the open Dependabot PRs.
  - The examples need no separate install or build.
  - `test/examples.test.ts` runs every example in CI.

### Not changed

- Swagger 2.0 output is still the default shape, and it is valid OpenAPI 3.0 and 3.1 too (upstream #26).
- `require: true` (rather than `required`) is not treated as required, because Mongoose ignores it as well. Whitelist it with `props: ['require']` to copy it (upstream #27).
- `omitFields: ['_id']` already removes `_id` (upstream #19).

## 1.5.1

- Repository moved to blugavere/mongoose-to-swagger.
