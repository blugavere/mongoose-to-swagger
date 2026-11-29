# Live demo

An Express app with a `Cat` model, documented by mongoose-to-swagger and served in Swagger UI.

```sh
npm install
npm run demo          # http://localhost:3000
```

- `/`: Swagger UI, with a picker for both documents
- `/openapi.json`: OpenAPI 3.1 (`refs: true`, `openapi: '3.1'`)
- `/swagger`: Swagger 2.0 (`refs: '#/definitions/'`, `openapi: '2.0'`)
- `/cats`: sample data that matches the schema

The demo imports the library from source (`lib/`), so edits show up on restart. `test/demo.test.ts` starts the app, validates both documents, and checks that the sample data matches the schema, so CI breaks if the demo does.
