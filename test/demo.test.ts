/**
 * The live demo (examples/demo) must keep working: start it, fetch every route, validate both
 * documents, and check its sample data against the schema it publishes.
 */
import { expect } from 'chai';
import type { AddressInfo } from 'net';
import type { Server } from 'http';
import SwaggerParser from '@apidevtools/swagger-parser';
import Ajv from 'ajv';
import addFormats from 'ajv-formats';

describe('live demo (examples/demo)', () => {
  let server: Server;
  let base: string;

  before(async () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { app } = require('../examples/demo/src/app');
    server = app.listen(0);
    await new Promise(resolve => server.once('listening', resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  after(() => {
    server?.close();
    // the demo registers models on the default mongoose instance; free the names for other suites
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mongoose = require('mongoose');
    delete mongoose.models.Cat;
    delete mongoose.models.Owner;
  });

  const get = async (path: string): Promise<any> => {
    const res: any = await fetch(base + path);
    expect(res.status, path).to.equal(200);
    return res;
  };

  it('serves Swagger UI with a picker for both documents', async () => {
    const html = await (await get('/')).text();
    expect(html).to.include('/swagger-ui/swagger-ui-bundle.js');
    expect(html).to.include("url: '/openapi.json'");
    expect(html).to.include("url: '/swagger'");
    const bundle = await get('/swagger-ui/swagger-ui-bundle.js');
    expect(bundle.headers.get('content-type')).to.match(/javascript/);
  });

  it('serves a valid OpenAPI 3.1 document', async () => {
    const doc = await (await get('/openapi.json')).json();
    await SwaggerParser.validate(structuredClone(doc)); // validate() dereferences in place
    expect(doc.components.schemas.Cat.properties.owner).to.deep.equal({ $ref: '#/components/schemas/Owner' });
    expect(doc.components.schemas.Cat.properties.microchip.type).to.deep.equal(['string', 'null']);
  });

  it('serves a valid Swagger 2.0 document', async () => {
    const doc = await (await get('/swagger')).json();
    await SwaggerParser.validate(structuredClone(doc));
    expect(doc.definitions.Cat.properties.owner).to.deep.equal({ $ref: '#/definitions/Owner' });
    expect(doc.definitions.Cat.properties.microchip['x-nullable']).to.equal(true);
  });

  it('its sample data matches the schema it publishes', async () => {
    const doc = await (await get('/openapi.json')).json();
    const cats = await (await get('/cats')).json();
    const ajv = new Ajv({ strict: false });
    addFormats(ajv);
    const validate = ajv.compile({ type: 'array', items: { $ref: '#/components/schemas/Cat' }, components: doc.components });
    expect(cats).to.have.length.greaterThan(0);
    expect(validate(cats), JSON.stringify(validate.errors)).to.equal(true);
    // the $ref is really resolved: an unpopulated id where the spec promises an Owner fails
    expect(validate([{ ...cats[0], owner: '65a0c0ffee0000000000a001' }])).to.equal(false);
  });
});
