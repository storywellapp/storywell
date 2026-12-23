#!/usr/bin/env node
// Adds a sample collection of real photographs: thirty that John H. White made in
// Chicago in 1973 for the Environmental Protection Agency. The National Archives
// holds them.
//
//   node scripts/seed-chicago.mjs            into your local archive
//   node scripts/seed-chicago.mjs --remote   into a published one (set R2_BUCKET and WRANGLER_ARGS)
//   node scripts/seed-chicago.mjs --remove   takes the collection out again
//
// Change the files in scripts/fixtures/chicago/, not this one, to correct a record.

import { fileURLToPath } from 'node:url';
import { seedSample } from './lib/seed-sample.mjs';

await seedSample(fileURLToPath(new URL('./fixtures/chicago/', import.meta.url)));
