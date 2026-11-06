export interface Features {
	stories: boolean;
	places: boolean;
}

export function readFeatures(value: string | null | undefined): Features {
	try {
		const parsed = JSON.parse(value ?? '{}');
		return { stories: parsed.stories !== false, places: parsed.places !== false };
	} catch {
		return { stories: true, places: true };
	}
}
