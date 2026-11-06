import type { EntityRef } from '../domain/EntityRef';
import type { Notifier } from '../ports/Notifier';
import type { LinkStyle } from '../settings';

export type LinkSeparator = 'newline' | 'comma' | 'bullet-list';

export interface Clipboard {
	writeText(text: string): Promise<void>;
}

export interface EditorTarget {
	/** Inserts text at the cursor; returns false when there is no active editor. */
	insertAtCursor(text: string): boolean;
}

/**
 * Neutralizes characters that would break a wikilink: brackets are removed;
 * `|`, `#`, `^` and line breaks become spaces; whitespace is collapsed.
 */
function neutralize(text: string): string {
	return text
		.replace(/[[\]]/g, '')
		.replace(/[|#^\r\n]/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();
}

function stripMarkdownExtension(path: string): string {
	return path.replace(/\.md$/i, '');
}

export function formatLink(ref: EntityRef, style: LinkStyle): string {
	const name = neutralize(ref.name);
	if (style === 'wikilink') {
		return `[[${name}]]`;
	}
	const target = neutralize(stripMarkdownExtension(ref.path));
	return style === 'alias' ? `[[${target}|${name}]]` : `[[${target}]]`;
}

export function formatLinks(
	refs: readonly EntityRef[],
	style: LinkStyle,
	separator: LinkSeparator,
): string {
	const links = refs.map((ref) => formatLink(ref, style));
	switch (separator) {
		case 'comma':
			return links.join(', ');
		case 'bullet-list':
			return links.map((link) => `- ${link}`).join('\n');
		case 'newline':
			return links.join('\n');
	}
}

export class LinkInserter {
	constructor(
		private readonly editor: EditorTarget | undefined,
		private readonly clipboard: Clipboard,
		private readonly notifier: Notifier,
	) {}

	async insert(
		refs: readonly EntityRef[],
		style: LinkStyle,
		separator: LinkSeparator,
	): Promise<void> {
		if (refs.length === 0) {
			return;
		}
		const text = formatLinks(refs, style, separator);
		if (this.editor?.insertAtCursor(text) === true) {
			return;
		}
		try {
			await this.clipboard.writeText(text);
			this.notifier.info('No active editor. Links copied to the clipboard.');
		} catch {
			this.notifier.error('Could not insert or copy the links.');
		}
	}
}
