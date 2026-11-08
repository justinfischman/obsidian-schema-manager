import type { EntityRef } from '../../domain/EntityRef';
import type { EntitySuggestion, EntitySuggestions } from '../../services/EntitySuggestions';
import type { InlineEntityParser, InlineTypeRef } from '../../services/InlineEntityParser';
import type { QuickCreateResult } from '../contracts';

export interface QuickCreateDeps {
	readonly parser: InlineEntityParser;
	readonly suggestions: EntitySuggestions;
	readonly types: () => readonly InlineTypeRef[];
	readonly list: (typeId: string) => Promise<readonly EntityRef[]>;
}

/** What accepting the highlighted item does to the dialog. */
export type QuickCreateOutcome =
	| { readonly kind: 'continue'; readonly input: string }
	| { readonly kind: 'done'; readonly result: QuickCreateResult };

/** Input text, suggestions and highlight of the quick create dialog. No DOM. */
export class QuickCreateState {
	private text = '';
	private shown: readonly EntitySuggestion[] = [];
	private highlighted = 0;
	private version = 0;
	private readonly cache = new Map<string, readonly EntityRef[]>();

	constructor(private readonly deps: QuickCreateDeps) {}

	get input(): string {
		return this.text;
	}

	get items(): readonly EntitySuggestion[] {
		return this.shown;
	}

	get selected(): number {
		return this.highlighted;
	}

	/** Re-reads the suggestions for new input. A slower earlier call that finishes late is ignored. */
	async setInput(text: string): Promise<void> {
		const version = ++this.version;
		this.text = text;
		const parse = this.deps.parser.parseBare(text);
		if (parse === undefined) {
			this.shown = [];
			this.highlighted = 0;
			return;
		}
		const entities = parse.stage === 'name' ? await this.entitiesOf(parse.typeId) : [];
		if (version !== this.version) return;
		this.shown = this.deps.suggestions.suggest(parse, this.deps.types(), entities);
		this.highlighted = this.deps.suggestions.defaultIndex(this.shown);
	}

	/** Moves the highlight, wrapping at both ends. */
	move(delta: number): void {
		const count = this.shown.length;
		if (count === 0) return;
		this.highlighted = (((this.highlighted + delta) % count) + count) % count;
	}

	/** Acts on the highlighted item only. Undefined when nothing is highlighted. */
	accept(): QuickCreateOutcome | undefined {
		const item = this.shown[this.highlighted];
		if (item === undefined) return undefined;
		if (item.kind === 'type') return { kind: 'continue', input: item.completion };
		if (item.kind === 'open') return { kind: 'done', result: { kind: 'open', ref: item.ref } };
		return { kind: 'done', result: { kind: 'create', typeId: item.typeId, name: item.name } };
	}

	private async entitiesOf(typeId: string): Promise<readonly EntityRef[]> {
		const cached = this.cache.get(typeId);
		if (cached !== undefined) return cached;
		// A type whose folder cannot be listed still allows creating a note.
		const entities = await this.deps.list(typeId).catch((): readonly EntityRef[] => []);
		this.cache.set(typeId, entities);
		return entities;
	}
}
