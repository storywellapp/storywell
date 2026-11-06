import type { RequestHandler } from './$types';

/** Crawlers that collect text for training AI models. Stewards decide whether to allow them. */
const AI_CRAWLERS = [
	'GPTBot',
	'ChatGPT-User',
	'OAI-SearchBot',
	'ClaudeBot',
	'anthropic-ai',
	'Claude-Web',
	'Google-Extended',
	'Applebot-Extended',
	'CCBot',
	'PerplexityBot',
	'Bytespider',
	'Amazonbot',
	'Meta-ExternalAgent',
	'FacebookBot',
	'cohere-ai'
];

export const GET: RequestHandler = ({ locals, url }) => {
	const lines = ['User-agent: *'];
	if (locals.env.DEMO_MODE === '1') {
		lines.push('Disallow: /');
	} else {
		lines.push('Disallow: /desk', 'Disallow: /deposit', 'Disallow: /receipt', 'Disallow: /join', 'Disallow: /file', 'Disallow: /narrator', '');
		if (!locals.site.aiCrawlers) {
			for (const bot of AI_CRAWLERS) lines.push(`User-agent: ${bot}`);
			lines.push('Disallow: /', '');
		}
		lines.push(`Sitemap: ${url.origin}/sitemap.xml`);
	}
	return new Response(lines.join('\n') + '\n', { headers: { 'Content-Type': 'text/plain' } });
};
