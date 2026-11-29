/**
 * Every example in examples/ must keep working. 01–04 are run exactly as the README says
 * (`npx tsx examples/<file>`) and their printed output is checked. 05 is started as a server:
 * every route is fetched, both documents are validated, and its sample data is checked against
 * the schema it publishes.
 */
import { expect } from 'chai';
import { execFileSync } from 'child_process';
import path from 'path';
import type { AddressInfo } from 'net';
import type { Server } from 'http';
import SwaggerParser from '@apidevtools/swagger-parser';
import Ajv from 'ajv';
import addFormats from 'ajv-formats';

const root = path.join(__dirname, '..');
const runExample = (file: string): any => {
  const stdout = execFileSync(process.execPath, ['--import', 'tsx', path.join('examples', file)], {
    cwd: root,
    encoding: 'utf8',
    env: { ...process.env, NODE_OPTIONS: '' },
  });
  return JSON.parse(stdout);
};

describe('examples', function () {
  this.timeout(30000);

  it('01-basic prints the schema for a model', () => {
    const out = runExample('01-basic.ts');
    expect(out.title).to.equal('Cat');
    expect(out.type).to.equal('object');
    expect(out.required).to.deep.equal(['name']);
    expect(out.properties.color.enum).to.deep.equal(['black', 'tabby', 'white']);
    expect(out.properties.vaccinations.items.required).to.deep.equal(['name']);
  });

  it('02-options shows props, omitFields and omitMongooseInternals', () => {
    const out = runExample('02-options.ts');
    expect(out.props.properties.email.example).to.equal('ada@example.com');
    expect(out.props.properties.plan.default).to.equal('free');
    expect(out.omitFields.properties).to.not.have.any.keys('passwordHash', '_id');
    expect(out.omitFields.properties.address.properties).to.have.keys('street', 'city');
    expect(out.omitMongooseInternals.properties).to.have.property('__v');
  });

  it('03-openapi-document prints a valid OpenAPI 3.1 document with $refs', async () => {
    const doc = runExample('03-openapi-document.ts');
    expect(doc.components.schemas.Post.properties.author).to.deep.equal({ $ref: '#/components/schemas/User' });
    await SwaggerParser.validate(structuredClone(doc));
  });

  it('04-validation-and-null shows validators and nullable fields per spec version', () => {
    const out = runExample('04-validation-and-null.ts');
    expect(out['openapi 3.1'].rating).to.deep.equal({ type: 'number', minimum: 1, maximum: 5 });
    expect(out['openapi 3.1'].slug.pattern).to.equal('^[a-z0-9-]+$');
    expect(out['openapi 2.0'].editedAt['x-nullable']).to.equal(true);
    expect(out['openapi 3.0'].editedAt.nullable).to.equal(true);
    expect(out['openapi 3.1'].editedAt.type).to.deep.equal(['string', 'null']);
    expect(out['openapi 3.1'].body).to.deep.equal({ type: 'string' });
    expect(out['openapi 3.1, nullable optional'].body).to.deep.equal({ type: ['string', 'null'] });
  });
});

describe('examples/05-express-swagger-ui (live server)', () => {
  let server: Server;
  let base: string;

  before(async () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { app } = require('../examples/05-express-swagger-ui');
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
