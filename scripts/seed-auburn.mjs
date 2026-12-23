#!/usr/bin/env node
// Adds a sample collection of real photographs of Auburn Avenue in Atlanta, with a
// walking tour. records.json gives the rights of each one and tour.json the sources.
//
//   node scripts/seed-auburn.mjs            into your local archive
//   node scripts/seed-auburn.mjs --remote   into a published one (set R2_BUCKET and WRANGLER_ARGS)
//   node scripts/seed-auburn.mjs --remove   takes the collection out again
//
// Change the files in scripts/fixtures/auburn/, not this one, to correct a record.

import { fileURLToPath } from 'node:url';
import { seedSample } from './lib/seed-sample.mjs';

await seedSample(fileURLToPath(new URL('./fixtures/auburn/', import.meta.url)));
