import type { Piece } from '../shared/bring/gather.ts';
import { describePrepared, prepareFile, sendPrepared, UNOPENED } from './intake.ts';
import { send } from './send.ts';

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
export async function sendFiles(importId: string, itemId: string, files: Piece[], done: (file: Piece, problem?: string, note?: string) => void) {
	let group: { file: Piece; note?: string; about: ReturnType<typeof describePrepared> }[] = [];
	let weight = 0;
	const attach = async () => {
		if (group.length === 0) return;
		const going = group;
		group = [];
		weight = 0;
		try {
			await send('/desk/api/import', { step: 'files', importId, itemId, files: going.map((entry) => entry.about) });
			for (const { file, note } of going) done(file, undefined, note);
		} catch (problem) {
			for (const { file } of going) done(file, (problem as Error).message);
		}
	};
	for (const file of files) {
		try {
			const opened = await file.open();
			const prepared = await prepareFile(opened, () => {});
			group.push({ file, note: prepared.unopened ? UNOPENED : undefined, about: await again(() => sendPrepared('/desk/api/blob', opened, prepared)) });
			weight += prepared.passages.reduce((sum, passage) => sum + passage.body.length, 0);
		} catch (problem) {
			done(file, (problem as Error).message || 'This file could not be read.');
		}
		if (group.length >= 10 || weight > 1_000_000) await attach();
	}
	await attach();
}
