/**
 * mongoose-to-swagger
 *
 * Converts a Mongoose model or schema into a Swagger 2.0 / OpenAPI 3.x schema object.
 *
 * The conversion walks Mongoose's compiled SchemaTypes (`schema.paths`) rather than the raw
 * schema definition, so it sees exactly what Mongoose sees: `typeKey`, `{ type: { type: String } }`,
 * fields named `description`/`enum`/`required`, `pick()`-ed schemas and every Mongoose version
 * from 6 to 9 are all handled the same way. Nothing here imports mongoose or bson; schemas are
 * read by duck typing so the caller's own mongoose instance (any supported version) is used.
 */

const DEFAULT_META_PROPS = ['enum', 'required', 'description'];
const MONGOOSE_INTERNALS = ['__v', 'id'];
const MAX_DEPTH = 64;
/** Keys a custom meta prop may never overwrite, or the output would stop being a schema. */
const STRUCTURAL_KEYS = new Set(['type', 'items', 'properties', 'additionalProperties', 'anyOf', '$ref']);
const JSON_TYPES = new Set(['string', 'number', 'integer', 'boolean', 'array', 'object']);

type JsonType = 'string' | 'number' | 'integer' | 'boolean' | 'array' | 'object';

// eslint-disable-next-line @typescript-eslint/no-namespace
namespace documentModel {
  export interface Options {
    /** Extra meta props to copy from a path's options onto its schema (`description`, `enum` and `required` are always on). */
    props?: string[];
    /**
     * Fields to omit. A bare name (`'_id'`) is omitted at every depth; a dotted path
     * (`'address.country'`) omits only that field.
     */
    omitFields?: string[];
    /** Omit `__v` and `id` (default `true`). */
    omitMongooseInternals?: boolean;
    /**
     * Emit `$ref` for ObjectId fields that declare a `ref`, instead of `{ type: 'string' }`.
     * `true` uses `#/components/schemas/` (OpenAPI 3); pass a string to set the prefix,
     * e.g. `'#/definitions/'` for Swagger 2.0. Default `false`: an unpopulated ref is a string.
     */
    refs?: boolean | string;
  }

  export interface SchemaObject {
    type?: JsonType;
    format?: string;
    enum?: unknown[];
    description?: string;
    items?: SchemaObject;
    properties?: Record<string, SchemaObject>;
    additionalProperties?: SchemaObject;
    required?: string[];
    anyOf?: SchemaObject[];
    $ref?: string;
    [key: string]: unknown;
  }

  /** A root-level field, as returned by `getFieldsFromMongooseSchema`. */
  export interface Field extends Omit<SchemaObject, 'required'> {
    field: string;
    /** `true` when the field is required on its parent; nested objects carry `required: string[]` instead. */
    required?: boolean | string[];
  }

  export interface ModelSchema {
    title?: string;
    required?: string[];
    /** Typed loosely (as in 1.x) so callers can walk nested properties without casts. */
    properties: Record<string, any>;
  }
}

type Options = documentModel.Options;
type SchemaObject = documentModel.SchemaObject;
type Field = documentModel.Field;

interface Context {
  props: string[];
  omit: Set<string>;
  refPrefix: string | null;
  stack: unknown[];
}

interface Converted {
  schema: SchemaObject;
  required: boolean;
}

const hasOwn = (obj: unknown, key: string): boolean =>
  obj != null && Object.prototype.hasOwnProperty.call(obj, key);

const isMongooseSchema = (value: any): boolean =>
  value != null && typeof value === 'object' && value.paths != null && typeof value.paths === 'object' && typeof value.path === 'function';

const mixedSchema = (): SchemaObject => ({ type: 'object', properties: {} });

/** `required: true` or `required: [true, 'message']`. A function means "sometimes", which a static schema can't express. */
const isStaticallyRequired = (required: unknown): boolean =>
  required === true || (Array.isArray(required) && required[0] === true);

const normalizeEnum = (raw: unknown): unknown[] | undefined => {
  if (raw == null) {
    return undefined;
  }

  if (Array.isArray(raw)) {
    return raw;
  }

  if (typeof raw === 'object') {
    const values = (raw as any).values;
    if (Array.isArray(values)) {
      return values;
    }

    return Object.values(raw as object);
  }

  return undefined;
};

/** String paths cast their enum values (`enum: [1, 2]` on a String is `['1', '2']`); prefer those. */
const enumOf = (schemaType: any, options: any): unknown[] | undefined => {
  if (Array.isArray(schemaType?.enumValues) && schemaType.enumValues.length > 0) {
    return [...schemaType.enumValues];
  }

  const values = normalizeEnum(options?.enum);
  return values && values.length > 0 ? [...values] : undefined;
};

const refName = (ref: unknown): string | null => {
  if (typeof ref === 'string') {
    return ref;
  }

  if (ref != null && typeof (ref as any).modelName === 'string') {
    return (ref as any).modelName;
  }

  return null; // a ref function is resolved per document; there is nothing static to point at
};

/** The SchemaType of an array's elements. Mongoose 9 renamed `$embeddedSchemaType`; 6–8 also expose `caster`. */
const arrayElementType = (schemaType: any): any =>
  schemaType.embeddedSchemaType ?? schemaType.$embeddedSchemaType ?? schemaType.caster ?? null;

/** The SchemaType of a Map's values. */
const mapValueType = (schemaType: any): any => schemaType.$__schemaType ?? null;

const isOmitted = (ctx: Context, name: string, path: string): boolean => ctx.omit.has(name) || ctx.omit.has(path);

/** Copy whitelisted meta props from a path's options. */
const copyMeta = (target: SchemaObject, options: any, ctx: Context): void => {
  if (options == null) {
    return;
  }

  for (const prop of ctx.props) {
    if (prop === 'required' || prop === 'enum' || STRUCTURAL_KEYS.has(prop) || !hasOwn(options, prop)) {
      continue;
    }

    const value = options[prop];
    // `null` is meaningful (e.g. `default: null`); `undefined` and functions (`default: Date.now`) are not serializable.
    if (value === undefined || typeof value === 'function') {
      continue;
    }

    target[prop] = value;
  }
};

const wantsEnum = (ctx: Context): boolean => ctx.props.includes('enum');

interface PathNode {
  name: string;
  schemaType?: any;
  children?: Map<string, PathNode>;
}

/**
 * Turn the flat `schema.paths` map ("meta.votes", "meta.favs") back into a tree, in definition order,
 * so that plain nested objects become nested object schemas.
 */
const buildPathTree = (schema: any): Map<string, PathNode> => {
  const root = new Map<string, PathNode>();
  for (const path of Object.keys(schema.paths)) {
    const parts = path.split('.');
    if (parts.includes('$*')) {
      continue; // Map value pseudo-paths ("toggles.$*"); handled through the Map's own SchemaType
    }

    let level = root;
    for (let i = 0; i < parts.length - 1; i++) {
      let node = level.get(parts[i]);
      if (!node) {
        node = { name: parts[i], children: new Map() };
        level.set(parts[i], node);
      }

      node.children ??= new Map();
      level = node.children;
    }

    const leafName = parts[parts.length - 1];
    const existing = level.get(leafName);
    if (existing) {
      existing.schemaType = schema.paths[path];
    } else {
      level.set(leafName, { name: leafName, schemaType: schema.paths[path] });
    }
  }

  return root;
};

/** Convert a Mongoose schema (root or subdocument) into an object schema. */
const convertSchema = (schema: any, ctx: Context, basePath: string): SchemaObject => {
  if (ctx.stack.includes(schema) || ctx.stack.length >= MAX_DEPTH) {
    // Recursive schema (e.g. a tree whose children are the same schema): stop instead of overflowing the stack.
    return { type: 'object' };
  }

  ctx.stack.push(schema);
  try {
    return objectFromFields(collectFields(schema, ctx, basePath));
  } finally {
    ctx.stack.pop();
  }
};

/** A converted field. `required` says whether the parent requires it; `schema.required` lists the field's own required children. */
interface Entry extends Converted {
  name: string;
}

const collectFields = (schema: any, ctx: Context, basePath: string): Entry[] =>
  entriesFromNodes(buildPathTree(schema), ctx, basePath);

const entriesFromNodes = (nodes: Map<string, PathNode>, ctx: Context, basePath: string): Entry[] => {
  const entries: Entry[] = [];
  for (const node of nodes.values()) {
    const path = basePath ? `${basePath}.${node.name}` : node.name;
    if (isOmitted(ctx, node.name, path)) {
      continue;
    }

    if (node.children) {
      // A plain nested object ({ meta: { votes: Number } }) is not a subdocument: Mongoose validates its
      // required fields on every save, so the object itself is required whenever one of its fields is.
      const schema = objectFromFields(entriesFromNodes(node.children, ctx, path));
      entries.push({ name: node.name, schema, required: Array.isArray(schema.required) && schema.required.length > 0 });
    } else {
      entries.push({ name: node.name, ...convertSchemaType(node.schemaType, ctx, path) });
    }
  }

  return entries;
};

/**
 * Legacy field shape for `getFieldsFromMongooseSchema`: the schema plus `field`, and `required: true`
 * when the parent requires it. An object that has its own required children keeps `required: string[]`
 * (valid schema); its own requiredness is then only visible through `documentModel`.
 */
const toField = ({ name, schema, required }: Entry): Field => {
  const field = { ...schema, field: name } as Field;
  if (required && !Array.isArray(schema.required)) {
    field.required = true;
  }

  return field;
};

/** Entries → `{ type: 'object', properties, required? }`. */
const objectFromFields = (entries: Entry[]): SchemaObject => {
  const properties: Record<string, SchemaObject> = {};
  const required: string[] = [];
  for (const { name, schema, required: isRequired } of entries) {
    if (isRequired) {
      required.push(name);
    }

    properties[name] = schema;
  }

  const result: SchemaObject = { type: 'object', properties };
  if (required.length > 0) {
    result.required = required;
  }

  return result;
};

const refSchema = (ctx: Context, ref: unknown): SchemaObject | null => {
  if (!ctx.refPrefix) {
    return null;
  }

  const name = refName(ref);
  return name ? { $ref: `${ctx.refPrefix}${name}` } : null;
};

/** Convert a single SchemaType. `path` is used for dotted `omitFields` inside subdocuments. */
const convertSchemaType = (schemaType: any, ctx: Context, path: string): Converted => {
  const options = schemaType?.options ?? {};
  const required = isStaticallyRequired(options.required);
  const instance = String(schemaType?.instance ?? '').toLowerCase();
  let schema: SchemaObject;

  switch (instance) {
    case 'string':
      schema = { type: 'string' };
      break;
    case 'number':
    case 'decimal128':
      schema = { type: 'number' };
      break;
    case 'double':
      schema = { type: 'number', format: 'double' };
      break;
    case 'int32':
      schema = { type: 'integer', format: 'int32' };
      break;
    case 'bigint':
      schema = { type: 'integer', format: 'int64' };
      break;
    case 'boolean':
      schema = { type: 'boolean' };
      break;
    case 'date':
      schema = { type: 'string', format: 'date-time' };
      break;
    case 'objectid':
      schema = refSchema(ctx, options.ref) ?? { type: 'string' };
      break;
    case 'uuid':
      schema = { type: 'string', format: 'uuid' };
      break;
    case 'buffer':
      schema = { type: 'string' };
      break;
    case 'mixed':
      schema = mixedSchema();
      break;
    case 'embedded':
      schema = schemaType.schema ? convertSchema(schemaType.schema, ctx, path) : mixedSchema();
      break;
    case 'array':
      schema = convertArray(schemaType, options, ctx, path);
      break;
    case 'map': {
      const valueType = mapValueType(schemaType);
      schema = {
        type: 'object',
        additionalProperties: valueType ? convertSchemaType(valueType, ctx, path).schema : mixedSchema(),
      };
      break;
    }

    case 'union':
      schema = {
        anyOf: (schemaType.schemaTypes ?? []).map((member: any) => convertSchemaType(member, ctx, path).schema),
      };
      break;
    default: {
      // A custom SchemaType (mongoose-long, mongoose-type-email, …): use its name only if it is a JSON type.
      schema = {};
      const guessed = mapMongooseTypeToSwaggerType(schemaType?.instance);
      if (guessed && JSON_TYPES.has(guessed)) {
        schema.type = guessed as JsonType;
      }
    }
  }

  if (schema.$ref) {
    // Swagger 2.0 and OpenAPI 3.0 ignore siblings of $ref; keep it bare.
    return { schema, required };
  }

  if (instance !== 'array' && wantsEnum(ctx)) {
    const values = enumOf(schemaType, options);
    if (values) {
      schema.enum = values;
    }
  }

  copyMeta(schema, options, ctx);
  return { schema, required };
};

const convertArray = (schemaType: any, options: any, ctx: Context, path: string): SchemaObject => {
  if (schemaType.schema) {
    // DocumentArray: [{ body: String }] or [SubSchema]
    return { type: 'array', items: convertSchema(schemaType.schema, ctx, path) };
  }

  const element = arrayElementType(schemaType);
  let items = element ? convertSchemaType(element, ctx, path).schema : mixedSchema();

  // `{ type: [ObjectId], ref: 'User' }` puts the ref on the array, not the element
  if (!items.$ref && hasOwn(options, 'ref')) {
    items = refSchema(ctx, options.ref) ?? items;
  }

  // `{ type: [String], enum: [...] }` constrains the elements, so it belongs on `items`
  if (!items.$ref && items.enum == null && wantsEnum(ctx)) {
    const values = enumOf(element, options);
    if (values) {
      items.enum = values;
    }
  }

  return { type: 'array', items };
};

/**
 * Map a raw Mongoose type declaration (a constructor, a type name or a SchemaType) to a JSON
 * Schema type. Kept for backwards compatibility as `documentModel.adjustType`; the converter
 * itself works from compiled SchemaTypes.
 */
function mapMongooseTypeToSwaggerType(type: any): JsonType | 'map' | null {
  if (!type) {
    return null;
  }

  let name: string | null = null;
  if (typeof type === 'string') {
    name = type;
  } else if (typeof type === 'function') {
    name = type.name;
  } else if (typeof type.instance === 'string') {
    name = type.instance;
  }

  if (name) {
    switch (name.toLowerCase().replace(/^schema(?=.)/, '')) {
      case 'string':
      case 'objectid':
      case 'uuid':
      case 'buffer':
      case 'date':
        return 'string';
      case 'number':
      case 'decimal128':
      case 'double':
        return 'number';
      case 'int32':
      case 'bigint':
        return 'integer';
      case 'boolean':
        return 'boolean';
      case 'array':
      case 'documentarray':
        return 'array';
      case 'map':
        return 'map';
      case 'mixed':
      case 'object':
      case 'embedded':
      case 'subdocument':
        return 'object';
      default:
        if (typeof type === 'string') {
          return null;
        }
    }
  }

  if (Array.isArray(type)) {
    return 'array';
  }

  if (typeof type === 'object' && type.type != null && type.type !== type) {
    return mapMongooseTypeToSwaggerType(type.type);
  }

  if (type.getters && Array.isArray(type.getters) && type.path != null) {
    return null; // a virtual
  }

  return 'object';
}

const buildContext = (options: Options = {}): Context => {
  const { props = [], omitFields = [], omitMongooseInternals = true, refs = false } = options;
  let refPrefix: string | null = null;
  if (refs === true) {
    refPrefix = '#/components/schemas/';
  } else if (typeof refs === 'string' && refs.length > 0) {
    refPrefix = refs;
  }

  return {
    props: [...new Set([...DEFAULT_META_PROPS, ...props])],
    omit: new Set([...(omitMongooseInternals ? MONGOOSE_INTERNALS : []), ...omitFields]),
    refPrefix,
    stack: [],
  };
};

const describeInput = (input: unknown): string => {
  if (input === null) {
    return 'null';
  }

  if (Array.isArray(input)) {
    return 'an array';
  }

  if (typeof input === 'object') {
    return `an object with keys [${Object.keys(input as object).slice(0, 5).join(', ')}]`;
  }

  return typeof input;
};

const resolveInput = (input: any): { schema: any; title?: string } => {
  if (isMongooseSchema(input)) {
    return { schema: input };
  }

  if (input != null && isMongooseSchema(input.schema)) {
    return { schema: input.schema, title: input.modelName };
  }

  throw new TypeError(
    `mongoose-to-swagger: expected a Mongoose model, a Mongoose schema, or { schema }, but got ${describeInput(input)}. ` +
    'If a module exports several models, pass one of them, e.g. m2s(models.Job).',
  );
};

/**
 * Root-level fields of a schema. Each field has a `field` name; required root fields have `required: true`.
 * Nested objects carry their own `required: string[]`.
 */
function getFieldsFromMongooseSchema(schema: any, options: Options = {}): Field[] {
  const ctx = buildContext(options);
  const { schema: resolved } = resolveInput(schema);
  ctx.stack.push(resolved);
  return collectFields(resolved, ctx, '').map(toField);
}

/**
 * Convert a Mongoose model (or schema, or `{ schema, modelName }`) into a Swagger / OpenAPI schema object.
 */
function documentModel(Model: any, options: Options = {}): documentModel.ModelSchema {
  const ctx = buildContext(options);
  const { schema, title } = resolveInput(Model);
  ctx.stack.push(schema);
  const { properties = {}, required } = objectFromFields(collectFields(schema, ctx, ''));
  const result: documentModel.ModelSchema = { title, required, properties };
  if (!result.required || result.required.length === 0) {
    delete result.required;
  }

  return result;
}

documentModel.adjustType = mapMongooseTypeToSwaggerType;
documentModel.getFieldsFromMongooseSchema = getFieldsFromMongooseSchema;
documentModel.default = documentModel;

export = documentModel;
