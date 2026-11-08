import type { EntityRef } from '../domain/EntityRef';
import type { EntityType } from '../domain/EntityType';
import type { EntityCreator } from '../commands/EntityCreator';
import type { Notifier } from '../ports/Notifier';
import type { EntitySuggestion, EntitySuggestions } from '../services/EntitySuggestions';
import type { InlineEntityParser, InlineParse, InlineTypeRef } from '../services/InlineEntityParser';
import { formatLink } from '../services/LinkInserter';
import type { SchemaManagerSettings } from '../settings';

export interface EditorPoint {
	readonly line: number;
	readonly ch: number;
}

/** The part of an editor the engine writes through. Obsidian's `Editor` satisfies it. */
export interface InlineEditorPort {
	getLine(line: number): string;
	replaceRange(replacement: string, from: EditorPoint, to: EditorPoint): void;
	setCursor(position: EditorPoint): void;
}

/** What the engine needs from the rest of the plugin. */
export interface InlineSuggestDeps {
	readonly parser: InlineEntityParser;
	readonly suggestions: EntitySuggestions;
	readonly creator: Pick<EntityCreator, 'create'>;
	readonly types: () => readonly EntityType[];
	readonly getType: (id: string) => EntityType | undefined;
	readonly listEntities: (typeId: string) => Promise<readonly EntityRef[]>;
	readonly settings: () => Pick<SchemaManagerSettings, 'inlineTrigger' | 'linkStyle'>;
	readonly notifier: Notifier;
}

/** An active inline request found before the cursor. Offsets are columns in the line. */
export interface InlineMatch {
	readonly parse: InlineParse;
	/** The trigger that was in effect when matched. */
	readonly trigger: string;
	/** Text from the trigger to the cursor, as typed. */
	readonly typed: string;
}

/** The text change that finishing a suggestion makes. */
export interface Replacement {
	readonly from: number;
	readonly to: number;
	readonly text: string;
}

/**
 * The testable logic behind the inline popup: finds the request before the cursor, builds the
 * items and applies the chosen one. Holds no Obsidian types; `InlineEntitySuggest` is the shell.
 */
export class InlineSuggestEngine {
	constructor(private readonly deps: InlineSuggestDeps) {}

	/** Finds the inline request ending at the cursor. Reads the trigger from settings on each call. */
	locate(linePrefix: string): InlineMatch | undefined {
		const trigger = this.deps.settings().inlineTrigger;
		const parse = this.deps.parser.parse(linePrefix, trigger);
		if (parse === undefined) return undefined;
		return { parse, trigger, typed: linePrefix.slice(parse.start, parse.end) };
	}

	async suggest(match: InlineMatch): Promise<EntitySuggestion[]> {
		const types: readonly InlineTypeRef[] = this.deps.types().map((t) => ({ id: t.id, name: t.name }));
		const entities = match.parse.stage === 'name' ? await this.deps.listEntities(match.parse.typeId) : [];
		return this.deps.suggestions.suggest(match.parse, types, entities);
	}

	/** The change for an item that needs no new note. Create has no replacement until the note exists. */
	replacementFor(item: EntitySuggestion, match: InlineMatch): Replacement | undefined {
		const { start, end } = match.parse;
		switch (item.kind) {
			case 'type':
				return { from: start + match.trigger.length, to: end, text: item.completion };
			case 'open':
				return { from: start, to: end, text: formatLink(item.ref, this.deps.settings().linkStyle) };
			case 'create':
				return undefined;
		}
	}

	/**
	 * Applies the item at `line`. Create goes through the shared create path first. The text is only
	 * replaced while the line still holds what was typed; otherwise nothing is overwritten.
	 */
	async apply(item: EntitySuggestion, match: InlineMatch, line: number, editor: InlineEditorPort): Promise<void> {
		try {
			await this.applyUnguarded(item, match, line, editor);
		} catch (error) {
			const detail = error instanceof Error && error.message !== '' ? ` ${error.message}` : '';
			this.deps.notifier.error(`Could not finish the suggestion.${detail}`);
		}
	}

	private async applyUnguarded(item: EntitySuggestion, match: InlineMatch, line: number, editor: InlineEditorPort): Promise<void> {
		if (item.kind === 'create' && !this.nameAgrees(item, match)) {
			this.deps.notifier.info('The text changed, so nothing was created. Select the suggestion again.');
			return;
		}
		const replacement = await this.resolve(item, match);
		if (replacement === undefined) return;
		const { from, to, text } = replacement;
		const current = editor.getLine(line);
		if (current.slice(match.parse.start, match.parse.end) !== match.typed) {
			if (item.kind === 'create') {
				this.deps.notifier.info(`Created ${item.name}. The text changed, so no link was inserted.`);
			}
			return;
		}
		editor.replaceRange(text, { line, ch: from }, { line, ch: to });
		editor.setCursor({ line, ch: from + text.length });
	}

	/** A Create item names the note; it only applies while the located request still holds that name. */
	private nameAgrees(item: Extract<EntitySuggestion, { kind: 'create' }>, match: InlineMatch): boolean {
		return match.parse.stage === 'name' && match.parse.name.trim() === item.name.trim();
	}

	private async resolve(item: EntitySuggestion, match: InlineMatch): Promise<Replacement | undefined> {
		if (item.kind !== 'create') return this.replacementFor(item, match);
		const type = this.deps.getType(item.typeId);
		if (type === undefined) {
			this.deps.notifier.error(`Unknown entity type: ${item.typeId}`);
			return undefined;
		}
		const created = await this.deps.creator.create(type, item.name);
		if (created === undefined) return undefined;
		const { start, end } = match.parse;
		return { from: start, to: end, text: formatLink(created.ref, this.deps.settings().linkStyle) };
	}
}
