/** Companies that keep files and understand the S3 language, with where to find what is asked for. */
export const COMPANIES = [
	{
		key: 'backblaze',
		name: 'Backblaze B2',
		example: 's3.us-east-005.backblazeb2.com',
		steps: [
			'Make an account at backblaze.com, with an email address your organization owns.',
			'Under Buckets, make one. Keep it private.',
			'Under Application Keys, add a key that can read and write in that bucket only. Backblaze shows the key once, so leave its page open until this works.',
			'The address is on the bucket, next to Endpoint.'
		]
	},
	{
		key: 'wasabi',
		name: 'Wasabi',
		example: 's3.us-east-1.wasabisys.com',
		steps: [
			'Make an account at wasabi.com, with an email address your organization owns.',
			'Make a bucket. Keep it private.',
			'Under Users, make one for Storywell, with access to that bucket only, and create an access key for it.',
			'The address depends on the region of the bucket. Wasabi lists them under “service URLs”.'
		]
	},
	{
		key: 'amazon',
		name: 'Amazon S3',
		example: 's3.us-east-1.amazonaws.com',
		steps: [
			'In your Amazon Web Services account, make a private bucket.',
			'Under IAM, make a user for Storywell who may read, write and delete in that bucket only, and create an access key for it.',
			'The address is s3, the region of the bucket, and amazonaws.com, with dots between them.'
		]
	},
	{
		key: 'other',
		name: 'Another that speaks S3',
		example: 's3.example.org',
		steps: [
			'Many companies, universities and office storage boxes can do this. Ask for “S3-compatible storage”.',
			'You need its address, its region if it has one, a private bucket, and a key that can read, write and delete in it.'
		]
	}
] as const;

export const companyName = (key: string) => COMPANIES.find((one) => one.key === key)?.name ?? 'Storage';

/** Most companies put the region in the address, so nobody has to know what a region is. */
export function regionOf(endpoint: string): string {
	const host = endpoint.replace(/^[a-z]+:\/\//i, '').split(/[/:]/)[0].toLowerCase();
	const found = /^s3[.-]([a-z0-9-]+)\.(backblazeb2|wasabisys|amazonaws)\.com$/.exec(host)?.[1];
	if (found) return found;
	return host.endsWith('.r2.cloudflarestorage.com') ? 'auto' : 'us-east-1';
}

/** The address of the storage, tidied, or what is wrong with it. */
export function readEndpoint(value: string, selfHosted: boolean): { endpoint: string } | { problem: string } {
	let url: URL;
	try {
		url = new URL(/^[a-z]+:\/\//i.test(value) ? value : `https://${value}`);
	} catch {
		return { problem: 'That is not a web address. The storage company shows it on the bucket’s page, for example s3.us-east-005.backblazeb2.com.' };
	}
	// A drive in the same building may have no certificate. Anything across the internet must.
	const near = selfHosted || ['localhost', '127.0.0.1'].includes(url.hostname);
	if (url.protocol !== 'https:' && !(near && url.protocol === 'http:')) return { problem: 'The address must start with https.' };
	if (url.username || url.password || url.search || url.hash) return { problem: 'Copy only the address, without anything after it.' };
	return { endpoint: url.origin + url.pathname.replace(/\/$/, '') };
}
