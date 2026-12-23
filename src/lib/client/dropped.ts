import { pieceOf, type Piece } from '../shared/bring/gather.ts';
import { MOST_FILES } from '../shared/bring/unzip.ts';

/** What somebody dropped on the page, with everything in any folder among it. */
export async function dropped(transfer: DataTransfer | null): Promise<Piece[]> {
	// These have to be asked for before anything else is waited on.
	const entries = [...(transfer?.items ?? [])].map((item) => item.webkitGetAsEntry?.()).filter((entry) => entry !== null && entry !== undefined);
	if (!entries.some((entry) => entry.isDirectory)) return [...(transfer?.files ?? [])].map((file) => pieceOf(file));
	const pieces: Piece[] = [];
	const walk = async (entry: FileSystemEntry, deep: number): Promise<void> => {
		if (pieces.length >= MOST_FILES || deep > 30) return;
		if (entry.isFile) {
			const file = await new Promise<File>((resolve, reject) => (entry as FileSystemFileEntry).file(resolve, reject));
			pieces.push(pieceOf(file, entry.fullPath));
			return;
		}
		const reader = (entry as FileSystemDirectoryEntry).createReader();
		// A folder is given a hundred at a time.
		for (;;) {
			const some = await new Promise<FileSystemEntry[]>((resolve, reject) => reader.readEntries(resolve, reject));
			if (some.length === 0) break;
			for (const one of some) await walk(one, deep + 1);
		}
	};
	for (const entry of entries) await walk(entry, 0);
	return pieces;
}

/** Gives a file made in the browser to the person. */
export function handOver(blob: Blob, name: string) {
	const link = document.createElement('a');
	link.href = URL.createObjectURL(blob);
	link.download = name;
	link.click();
	setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}
