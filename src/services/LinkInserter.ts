import type { EntityRef } from '../domain/EntityRef';
import type { Notifier } from '../ports/Notifier';

export type LinkSeparator = 'newline' | 'comma' | 'bullet-list';

export interface Clipboard {
	writeText(text: string): Promise<void>;
}

export interface EditorTarget {
	/** Inserts text at the cursor; returns false when there is no active editor. */
	insertAtCursor(text: string): boolean;
}

export function formatLink(ref: EntityRef): string {
	return ref.toWikiLink();
}

export function formatLinks(refs: readonly EntityRef[], separator: LinkSeparator): string {
	const links = refs.map((ref) => formatLink(ref));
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

	async insert(refs: readonly EntityRef[], separator: LinkSeparator): Promise<void> {
		if (refs.length === 0) {
			return;
		}
		const text = formatLinks(refs, separator);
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
