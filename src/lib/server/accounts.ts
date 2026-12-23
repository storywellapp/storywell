import { one } from './db.ts';
import { saveSetting } from './site.ts';
import { ACCOUNT_FIELDS, type Accounts } from '../shared/accounts.ts';

export { accountLines } from '../shared/accounts.ts';

export async function readAccounts(db: D1Database): Promise<Accounts> {
	const row = await one<{ value: string }>(db, "SELECT value FROM setting WHERE key = 'accounts'");
	try {
		return JSON.parse(row?.value ?? '{}') as Accounts;
	} catch {
		return {};
	}
}

export async function saveAccounts(db: D1Database, form: FormData): Promise<Accounts> {
	const accounts: Accounts = { checked_at: Date.now() };
	for (const field of ACCOUNT_FIELDS) {
		const value = String(form.get(field.key) ?? '').trim().slice(0, 'type' in field && field.type === 'long' ? 4000 : 400);
		if (value) accounts[field.key] = value;
	}
	await saveSetting(db, 'accounts', JSON.stringify(accounts));
	return accounts;
}
