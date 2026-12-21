import { serveLogo } from '#lib/server/files.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = ({ locals, params }) => serveLogo(locals.env, locals.site.logo, params.sha);
