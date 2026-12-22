/** A refusal from the server, in words for the person. Sending the same thing again would not help. */
export class Refused extends Error {}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Sends JSON and tries again if the connection drops or the server is busy.
 * Only for requests that are safe to send twice.
 */
export async function send<T>(url: string, body: unknown, onWait?: (seconds: number) => void): Promise<T> {
	const text = JSON.stringify(body);
	for (let attempt = 0; ; attempt++) {
		let message = 'The connection dropped.';
		try {
			const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: text });
			const data = (await response.json().catch(() => ({}))) as T & { message?: string };
			if (response.ok) return data;
			message = data.message ?? `The server answered ${response.status}.`;
			if (response.status < 500 && response.status !== 429) throw new Refused(message);
		} catch (problem) {
			if (problem instanceof Refused) throw problem;
		}
		if (attempt >= 5) throw new Error(message);
		const seconds = 2 ** attempt;
		onWait?.(seconds);
		await wait(seconds * 1000);
	}
}
