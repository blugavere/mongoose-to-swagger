# Examples

Each example is one file that shows one use case. Run any of them from the repo root after `npm install`. No build step is needed, because `mongoose-to-swagger` resolves to `lib/` through `tsconfig.json` paths.

| Example | Shows | Run |
|---|---|---|
| [`01-basic.ts`](01-basic.ts) | A model becomes a schema object | `npx tsx examples/01-basic.ts` |
| [`02-options.ts`](02-options.ts) | `props`, `omitFields` (including dotted paths) and `omitMongooseInternals` | `npx tsx examples/02-options.ts` |
| [`03-openapi-document.ts`](03-openapi-document.ts) | Several models linked by `$ref` in a complete OpenAPI 3.1 document | `npx tsx examples/03-openapi-document.ts` |
| [`04-validation-and-null.ts`](04-validation-and-null.ts) | Validators carried over, and nullable fields for Swagger 2.0, OpenAPI 3.0 and 3.1 | `npx tsx examples/04-validation-and-null.ts` |
| [`05-express-swagger-ui.ts`](05-express-swagger-ui.ts) | A live Express API serving its documents in Swagger UI | `npm run demo`, then open http://localhost:3000 |
| [`generate_swagger.js`](generate_swagger.js) | The original 1.x example, in plain JavaScript against the built package | `npm run build && node examples/generate_swagger.js` |

Examples 01–04 print JSON to stdout and exit, so their output can be read directly, by a person or an agent. Example 05 serves:

- `/`: Swagger UI ([`swagger-ui.html`](swagger-ui.html), with assets from the `swagger-ui-dist` package)
- `/openapi.json`
- `/swagger`
- `/cats`

In your own project, import the package the same way the examples do:

```ts
import m2s from 'mongoose-to-swagger';
```

`test/examples.test.ts` runs every example in CI and checks its output, so a broken example fails the build.
