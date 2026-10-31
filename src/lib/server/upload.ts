import { error, json } from '@sveltejs/kit';
import { one } from './db.ts';
import { blobKey, cleanMime, isSha256, recordProof, rememberBlob, SINGLE_UPLOAD_LIMIT, storeUpload } from './files.ts';

/**
 * One upload protocol, used by the Desk and by deposit links. Callers decide who
 * may upload before calling this.
 *
 * Files under the single-request limit go up in one PUT. Larger ones use R2
 * multipart through the Worker, so no storage credentials reach the browser.
 */
export async function handleUpload(
	env: Env,
	request: Request,
	url: URL,
	owner: string,
	maxBytes = Number.MAX_SAFE_INTEGER
): Promise<Response> {
	const sha256 = url.searchParams.get('sha256') ?? '';
	if (!isSha256(sha256)) error(400, 'That is not a valid file hash.');
	const mime = cleanMime(url.searchParams.get('mime'));
	const step = url.searchParams.get('step') ?? 'single';
	const key = blobKey(sha256);

	if (step === 'single') {
		const size = Number(request.headers.get('content-length'));
		if (!size || size > Math.min(SINGLE_UPLOAD_LIMIT, maxBytes) || !request.body) error(413, 'That file is too large to send in one go.');
		await storeUpload(env, sha256, mime, request.body, size);
		await recordProof(env.DB, sha256, owner);
		return json({ ok: true });
	}

	if (step === 'create') {
		if (Number(url.searchParams.get('size')) > maxBytes) error(413, 'That file is too large.');
		// A multipart upload cannot be checked against its hash, so it may never replace stored bytes.
		if (await one(env.DB, 'SELECT 1 FROM blob WHERE sha256 = ?', [sha256])) {
			error(409, 'This exact file is already in the archive.');
		}
		const upload = await env.FILES.createMultipartUpload(key, { httpMetadata: { contentType: mime } });
		return json({ uploadId: upload.uploadId });
	}

	const uploadId = url.searchParams.get('uploadId') ?? '';
	if (!uploadId) error(400, 'Missing upload id.');
	const upload = env.FILES.resumeMultipartUpload(key, uploadId);

	if (step === 'part') {
		const partNumber = Number(url.searchParams.get('part'));
		if (!Number.isInteger(partNumber) || partNumber < 1 || partNumber > 10000 || !request.body) {
			error(400, 'That part is not valid.');
		}
		const part = await upload.uploadPart(partNumber, request.body);
		return json(part);
	}

	if (step === 'complete') {
		const { parts, size } = (await request.json()) as { parts: R2UploadedPart[]; size: number };
		const object = await upload.complete(parts);
		if (object.size !== size) {
			await env.FILES.delete(key);
			error(422, 'The file did not arrive whole. Please try again.');
		}
		// The whole-file hash cannot be checked here. The daily job checks it.
		await rememberBlob(env.DB, sha256, size, mime);
		await recordProof(env.DB, sha256, owner);
		return json({ ok: true });
	}

	error(400, 'Unknown upload step.');
}
