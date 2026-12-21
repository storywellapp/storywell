import { prepareFile, uploadBlob, type Prepared } from './intake.ts';
import { send } from './send.ts';

/** What the server needs to know about one uploaded file. The same shape /desk/add sends. */
const describe = (prepared: Prepared) => ({
	sha256: prepared.sha256,
	name: prepared.name,
	pages: prepared.pages,
	textState: prepared.textState,
	passages: prepared.passages,
	thumbSha256: prepared.thumbSha256
});

/** Uploads are safe to repeat: the bytes are stored by their own fingerprint. */
async function again<T>(work: () => Promise<T>): Promise<T> {
	for (let attempt = 0; ; attempt++) {
		try {
			return await work();
		} catch (problem) {
			if (attempt >= 4 || /\(4\d\d\)/.test((problem as Error).message)) throw problem;
			await new Promise((resolve) => setTimeout(resolve, 2 ** attempt * 1000));
		}
	}
}

/**
 * Prepares and sends the files of one item, in order, then attaches them. A
 * file that cannot be read or sent is reported and the rest still go.
 */
export async function sendFiles(importId: string, itemId: string, files: File[], done: (file: File, problem?: string) => void) {
	let group: { file: File; about: ReturnType<typeof describe> }[] = [];
	let weight = 0;
	const attach = async () => {
		if (group.length === 0) return;
		const going = group;
		group = [];
		weight = 0;
		try {
			await send('/desk/api/import', { step: 'files', importId, itemId, files: going.map((entry) => entry.about) });
			for (const { file } of going) done(file);
		} catch (problem) {
			for (const { file } of going) done(file, (problem as Error).message);
		}
	};
	for (const file of files) {
		try {
			const prepared = await prepareFile(file, () => {});
			await again(() => uploadBlob('/desk/api/blob', file, prepared.sha256, prepared.mime));
			if (prepared.thumb && prepared.thumbSha256) await again(() => uploadBlob('/desk/api/blob', prepared.thumb!, prepared.thumbSha256!, 'image/webp'));
			group.push({ file, about: describe(prepared) });
			weight += prepared.passages.reduce((sum, passage) => sum + passage.body.length, 0);
		} catch (problem) {
			done(file, (problem as Error).message || 'This file could not be read.');
		}
		if (group.length >= 10 || weight > 1_000_000) await attach();
	}
	await attach();
}
