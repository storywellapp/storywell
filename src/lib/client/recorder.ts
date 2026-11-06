/**
 * Records in the browser and keeps every few seconds of sound on this device
 * as it goes, so a closed tab or a dead battery does not lose an interview.
 * Nothing here leaves the device until the steward saves.
 */
const NAME = 'storywell-recordings';
const SLICE_MS = 4000;

export interface Unfinished {
	id: string;
	label: string;
	mime: string;
	startedAt: number;
	size: number;
}

function open(): Promise<IDBDatabase> {
	return new Promise((resolve, reject) => {
		const request = indexedDB.open(NAME, 1);
		request.onupgradeneeded = () => {
			const db = request.result;
			db.createObjectStore('sessions', { keyPath: 'id' });
			db.createObjectStore('chunks', { autoIncrement: true }).createIndex('session', 'session');
		};
		request.onsuccess = () => resolve(request.result);
		request.onerror = () => reject(request.error);
	});
}

function done(tx: IDBTransaction): Promise<void> {
	return new Promise((resolve, reject) => {
		tx.oncomplete = () => resolve();
		tx.onerror = () => reject(tx.error);
		tx.onabort = () => reject(tx.error);
	});
}

async function chunksOf(db: IDBDatabase, id: string): Promise<Blob[]> {
	const tx = db.transaction('chunks', 'readonly');
	const request = tx.objectStore('chunks').index('session').getAll(IDBKeyRange.only(id));
	return new Promise((resolve, reject) => {
		request.onsuccess = () => resolve((request.result as { data: Blob }[]).map((row) => row.data));
		request.onerror = () => reject(request.error);
	});
}

export async function unfinished(): Promise<Unfinished[]> {
	if (!('indexedDB' in globalThis)) return [];
	try {
		const db = await open();
		const tx = db.transaction('sessions', 'readonly');
		const request = tx.objectStore('sessions').getAll();
		const sessions = await new Promise<Omit<Unfinished, 'size'>[]>((resolve, reject) => {
			request.onsuccess = () => resolve(request.result);
			request.onerror = () => reject(request.error);
		});
		const out: Unfinished[] = [];
		for (const session of sessions) {
			const size = (await chunksOf(db, session.id)).reduce((sum, blob) => sum + blob.size, 0);
			if (size > 0) out.push({ ...session, size });
		}
		return out.sort((a, b) => b.startedAt - a.startedAt);
	} catch {
		return [];
	}
}

export async function recover(id: string): Promise<{ blob: Blob; mime: string; label: string } | null> {
	const db = await open();
	const tx = db.transaction('sessions', 'readonly');
	const request = tx.objectStore('sessions').get(id);
	const session = await new Promise<Omit<Unfinished, 'size'> | undefined>((resolve) => {
		request.onsuccess = () => resolve(request.result);
		request.onerror = () => resolve(undefined);
	});
	if (!session) return null;
	return { blob: new Blob(await chunksOf(db, id), { type: session.mime }), mime: session.mime, label: session.label };
}

export async function forget(id: string) {
	try {
		const db = await open();
		const keys = await new Promise<IDBValidKey[]>((resolve, reject) => {
			const request = db.transaction('chunks', 'readonly').objectStore('chunks').index('session').getAllKeys(IDBKeyRange.only(id));
			request.onsuccess = () => resolve(request.result);
			request.onerror = () => reject(request.error);
		});
		const tx = db.transaction(['chunks', 'sessions'], 'readwrite');
		for (const key of keys) tx.objectStore('chunks').delete(key);
		tx.objectStore('sessions').delete(id);
		await done(tx);
	} catch {
		// Nothing to clear.
	}
}

/** The best format this browser can record, without codec details. */
export function pickFormat(video: boolean): { recorder: string; mime: string } | null {
	if (typeof MediaRecorder === 'undefined') return null;
	const options = video
		? [
				['video/webm;codecs=vp9,opus', 'video/webm'],
				['video/webm', 'video/webm'],
				['video/mp4', 'video/mp4']
			]
		: [
				['audio/webm;codecs=opus', 'audio/webm'],
				['audio/mp4', 'audio/mp4'],
				['audio/webm', 'audio/webm']
			];
	const found = options.find(([type]) => MediaRecorder.isTypeSupported(type));
	return found ? { recorder: found[0], mime: found[1] } : null;
}

export class Session {
	readonly id = crypto.randomUUID();
	private recorder: MediaRecorder;
	private parts: Blob[] = [];
	private db: Promise<IDBDatabase | null>;
	private saving: Promise<void> = Promise.resolve();
	stored = true;

	constructor(
		stream: MediaStream,
		private format: { recorder: string; mime: string },
		private label: string
	) {
		this.recorder = new MediaRecorder(stream, { mimeType: format.recorder, audioBitsPerSecond: 128000 });
		this.db = open().catch(() => null);
		this.recorder.ondataavailable = (event) => {
			if (!event.data.size) return;
			this.parts.push(event.data);
			this.saving = this.saving.then(() => this.keep(event.data));
		};
	}

	private async keep(data: Blob) {
		const db = await this.db;
		if (!db) {
			this.stored = false;
			return;
		}
		try {
			const tx = db.transaction('chunks', 'readwrite');
			tx.objectStore('chunks').add({ session: this.id, data });
			await done(tx);
		} catch {
			this.stored = false;
		}
	}

	async start() {
		const db = await this.db;
		if (db) {
			const tx = db.transaction('sessions', 'readwrite');
			tx.objectStore('sessions').put({ id: this.id, label: this.label, mime: this.format.mime, startedAt: Date.now() });
			await done(tx).catch(() => (this.stored = false));
		} else this.stored = false;
		this.recorder.start(SLICE_MS);
	}

	get state() {
		return this.recorder.state;
	}

	pause() {
		if (this.recorder.state === 'recording') this.recorder.pause();
	}

	resume() {
		if (this.recorder.state === 'paused') this.recorder.resume();
	}

	stop(): Promise<Blob> {
		return new Promise((resolve) => {
			this.recorder.onstop = async () => {
				await this.saving;
				resolve(new Blob(this.parts, { type: this.format.mime }));
			};
			this.recorder.stop();
		});
	}
}
