/** The optional parts of a collection. All are on unless a steward turns one off. */
export const FEATURES = ['exhibits', 'stories', 'gatherings', 'places', 'interviews', 'names', 'findings'] as const;
export type Feature = (typeof FEATURES)[number];
export type Features = Record<Feature, boolean>;

export function readFeatures(value: string | null | undefined): Features {
	let parsed: Partial<Record<Feature, unknown>> = {};
	try {
		parsed = JSON.parse(value ?? '{}') ?? {};
	} catch {
		// An unreadable setting counts as nothing turned off.
	}
	return Object.fromEntries(FEATURES.map((key) => [key, parsed[key] !== false])) as Features;
}
