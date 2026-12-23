import { asPlainScript } from '#lib/exhibit/embed-script.ts';
import names from './offline-names.js?raw';
import worker from './walk-worker.js?raw';

/** What /walk-worker.js sends: the names both sides use, then the worker. */
export const walkScript = `${asPlainScript(names)}\n${worker.replace(/^\/\/.*\n|^import .*\n+/gm, '')}`;
