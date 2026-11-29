/**
 * The mongoose instance under test. `MONGOOSE_VERSION=6|7|8|9` picks one of the aliased
 * dev dependencies (mongoose6, mongoose7, mongoose8, mongoose) so the same suite runs
 * against every supported major. Types always come from the latest mongoose.
 */
import type * as MongooseModule from 'mongoose';

const packages: Record<string, string> = {
  6: 'mongoose6',
  7: 'mongoose7',
  8: 'mongoose8',
  9: 'mongoose',
};

const requested = process.env.MONGOOSE_VERSION ?? '9';
const pkg = packages[requested];
if (!pkg) {
  throw new Error(`MONGOOSE_VERSION must be one of ${Object.keys(packages).join(', ')}, got ${requested}`);
}

// eslint-disable-next-line @typescript-eslint/no-require-imports
const mongoose: typeof MongooseModule = require(pkg);

export const version: string = (mongoose as any).version;
export const major = Number(version.split('.')[0]);
export const { Schema } = mongoose;
export default mongoose;
