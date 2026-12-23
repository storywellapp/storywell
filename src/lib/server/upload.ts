import { phrase } from '../i18n/say.ts';
import { error, json } from '@sveltejs/kit';
import { one, randomToken, run } from './db.ts';
import {
	blobKey,
	cleanMime,
	isSha256,
	LARGEST_FILE,
	PART_SIZE,
	recordProof,
	rememberBlob,
	SINGLE_UPLOAD_LIMIT,
	storeUpload
} from './files.ts';

interface PendingUpload {
	upload_id: string;
	object_key: string;
	owner: string;
	sha256: string;
	mime: string;
	size: number;
}

/**
 * One upload protocol, used by the Desk and by deposit links. Callers decide who
 * may upload before calling this.
 *
 * Small files go up in one PUT, and R2 checks them against their hash. Larger
 * ones go up in parts under a random key. When the last part arrives, the whole
 * file is written to its final place with the same check, so a false hash can
 * never reach the store, and nobody learns whether a file was already here.
 */
export async function handleUpload(
	env: Env,
	request: Request,
	url: URL,
	owner: string,
	maxBytes = LARGEST_FILE
): Promise<Response> {
	const step = url.searchParams.get('step') ?? 'single';

	if (step === 'single' || step === 'create') {
		const sha256 = url.searchParams.get('sha256') ?? '';
		if (!isSha256(sha256)) error(400, phrase('That is not a valid file hash.'));
		const mime = cleanMime(url.searchParams.get('mime'));

		if (step === 'single') {
			const size = Number(request.headers.get('content-length'));
			if (!size || size > Math.min(SINGLE_UPLOAD_LIMIT, maxBytes) || !request.body) {
				error(413, phrase('That file is too large to send in one go.'));
			}
			await storeUpload(env, sha256, mime, request.body, size);
			await recordProof(env.DB, sha256, owner);
			return json({ ok: true });
		}

		const size = Number(url.searchParams.get('size'));
		if (!Number.isSafeInteger(size) || size <= SINGLE_UPLOAD_LIMIT) error(400, phrase('Send files this small in one go.'));
		if (size > maxBytes) error(413, phrase('That file is too large.'));
		const objectKey = `pending/${randomToken(16)}`;
		const upload = await env.FILES.createMultipartUpload(objectKey, { httpMetadata: { contentType: mime } });
		await run(
			env.DB,
			'INSERT INTO pending_upload (upload_id, object_key, owner, sha256, mime, size, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
			[upload.uploadId, objectKey, owner, sha256, mime, size, Date.now()]
		);
		return json({ uploadId: upload.uploadId });
	}

	// Parts belong to the person who started the upload, and to that upload's key.
	const pending = await one<PendingUpload>(
		env.DB,
		'SELECT * FROM pending_upload WHERE upload_id = ? AND owner = ?',
		[url.searchParams.get('uploadId') ?? '', owner]
	);
	if (!pending) error(404, phrase('We could not find that upload.'));
	const upload = env.FILES.resumeMultipartUpload(pending.object_key, pending.upload_id);

	if (step === 'part') {
		const partNumber = Number(url.searchParams.get('part'));
		const parts = Math.ceil(pending.size / PART_SIZE);
		const length = Number(request.headers.get('content-length'));
		if (!Number.isInteger(partNumber) || partNumber < 1 || partNumber > parts || !request.body) {
			error(400, phrase('That part is not valid.'));
		}
		if (!length || length > PART_SIZE) error(413, phrase('That part is too large.'));
		return json(await upload.uploadPart(partNumber, request.body));
	}

	if (step === 'complete') {
		const { parts } = (await request.json()) as { parts: R2UploadedPart[] };
		const assembled = await upload.complete(parts);
		const finish = async () => {
			await env.FILES.delete(pending.object_key);
			await run(env.DB, 'DELETE FROM pending_upload WHERE upload_id = ?', [pending.upload_id]);
		};
		if (assembled.size !== pending.size) {
			await finish();
			error(422, phrase('The file did not arrive whole. Please try again.'));
		}
		const stored = await env.FILES.get(pending.object_key);
		if (!stored) error(422, phrase('The file did not arrive whole. Please try again.'));
		try {
			await env.FILES.put(blobKey(pending.sha256), stored.body, {
				sha256: pending.sha256,
				httpMetadata: { contentType: pending.mime }
			});
		} catch {
			await finish();
			error(422, phrase('The file changed on the way here. Please try again.'));
		}
		await finish();
		await rememberBlob(env.DB, pending.sha256, pending.size, pending.mime);
		await recordProof(env.DB, pending.sha256, owner);
		return json({ ok: true });
	}

	error(400, phrase('Unknown upload step.'));
}
