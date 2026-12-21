import element from './embed-element.js?raw';
import embedCss from './embed.css?raw';
import enhance from './enhance.js?raw';
import exhibitCss from './exhibit.css?raw';

/** A module's code with its exports made ordinary, so it can sit in a plain script. */
export const asPlainScript = (source: string) => source.replace(/^export\s+(?=(?:async\s+)?(?:function|const|let|class)\b)/gm, '');

export { embedCss, exhibitCss };
export const enhanceScript = asPlainScript(enhance);

/** What /embed/v1.js sends. Everything is inside one function, so it leaves no names on the page. */
export const embedScript = `/* Storywell. Shows public pages from a Storywell archive. AGPL-3.0, https://storywell.app */
(() => {
'use strict';
const EMBED_CSS = ${JSON.stringify(embedCss)};
${enhanceScript}
${element}
})();
`;
