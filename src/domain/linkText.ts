/**
 * Neutralizes characters that would break a wikilink: brackets are removed;
 * `|`, `#`, `^` and line breaks become spaces; whitespace is collapsed.
 */
export function neutralizeLinkText(text: string): string {
	return text
		.replace(/[[\]]/g, '')
		.replace(/[|#^\r\n]/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();
}
