/** Splits a migration file into statements. Triggers keep their inner semicolons. */
export function splitStatements(source: string): string[] {
	const statements: string[] = [];
	let current = '';
	for (const line of source.split('\n')) {
		const code = line.replace(/--.*$/, '').trimEnd();
		if (!code.trim()) continue;
		current += `${code}\n`;
		const ended = /^\s*CREATE\s+TRIGGER/i.test(current) ? /\bEND;$/i.test(code.trim()) : code.endsWith(';');
		if (ended) {
			statements.push(current.trim());
			current = '';
		}
	}
	if (current.trim()) statements.push(current.trim());
	return statements;
}
