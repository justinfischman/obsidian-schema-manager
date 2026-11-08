import type { EntityRef } from '../domain/EntityRef';
import type { InlineParse, InlineTypeRef } from './InlineEntityParser';

/** Offers to finish the type: choosing it should put `<typeId>:` after the trigger. */
export interface TypeSuggestion {
	readonly kind: 'type';
	readonly typeId: string;
	readonly label: string;
	/** Text that replaces what was typed after the trigger. */
	readonly completion: string;
}

/** An existing entity to open or link. */
export interface OpenSuggestion {
	readonly kind: 'open';
	readonly ref: EntityRef;
	readonly label: string;
}

/** Create a new entity. Always last, and only when the name is not empty and not taken. */
export interface CreateSuggestion {
	readonly kind: 'create';
	readonly typeId: string;
	/** The name as typed, trimmed. The create path cleans it further. */
	readonly name: string;
	readonly label: string;
}

export type EntitySuggestion = TypeSuggestion | OpenSuggestion | CreateSuggestion;

export const DEFAULT_SUGGESTION_LIMIT = 50;

/** Ranks types and existing entities for an inline parse. Pure: callers supply the data. */
export class EntitySuggestions {
	constructor(private readonly limit: number = DEFAULT_SUGGESTION_LIMIT) {}

	/**
	 * Type stage: types matching what was typed (exact, then prefix, then contains; all types when
	 * nothing is typed). Name stage: `entities` of the resolved type that match the name (exact,
	 * prefix, contains), at most `limit`, then a Create item when the name is not empty and no
	 * entity has exactly that name. Callers pass the entities of `parse.typeId` only.
	 */
	suggest(
		parse: InlineParse,
		types: readonly InlineTypeRef[],
		entities: readonly EntityRef[],
	): EntitySuggestion[] {
		if (parse.stage === 'type') return this.suggestTypes(parse.typeQuery, types);
		return this.suggestEntities(parse.typeId, parse.name, entities);
	}

	/** Index to highlight first: the Create item when present (the user typed a new name), else the first. */
	defaultIndex(items: readonly EntitySuggestion[]): number {
		const create = items.findIndex((item) => item.kind === 'create');
		return create === -1 ? 0 : create;
	}

	private suggestTypes(query: string, types: readonly InlineTypeRef[]): EntitySuggestion[] {
		const needle = query.trim().toLowerCase();
		const ranked: { type: InlineTypeRef; rank: number }[] = [];
		for (const type of types) {
			const rank = needle === '' ? 0 : bestRank(needle, [type.id.toLowerCase(), type.name.toLowerCase()]);
			if (rank !== undefined) ranked.push({ type, rank });
		}
		ranked.sort((a, b) => a.rank - b.rank || a.type.name.localeCompare(b.type.name));
		return ranked.slice(0, this.limit).map(({ type }) => ({
			kind: 'type',
			typeId: type.id,
			label: type.name,
			completion: `${type.id}:`,
		}));
	}

	private suggestEntities(
		typeId: string,
		name: string,
		entities: readonly EntityRef[],
	): EntitySuggestion[] {
		const needle = name.trim().toLowerCase();
		const ranked: { ref: EntityRef; rank: number }[] = [];
		for (const ref of entities) {
			const rank = needle === '' ? 0 : bestRank(needle, [ref.name.toLowerCase()]);
			if (rank !== undefined) ranked.push({ ref, rank });
		}
		ranked.sort((a, b) => a.rank - b.rank || a.ref.name.localeCompare(b.ref.name));
		const items: EntitySuggestion[] = ranked
			.slice(0, this.limit)
			.map(({ ref }) => ({ kind: 'open', ref, label: ref.name }));
		const exists = entities.some((ref) => ref.name.trim().toLowerCase() === needle);
		if (needle !== '' && !exists) {
			const trimmed = name.trim();
			items.push({ kind: 'create', typeId, name: trimmed, label: `Create "${trimmed}"` });
		}
		return items;
	}
}

/** 0 exact, 1 prefix, 2 contains; undefined when no candidate contains the needle. */
function bestRank(needle: string, candidates: readonly string[]): number | undefined {
	if (candidates.some((c) => c === needle)) return 0;
	if (candidates.some((c) => c.startsWith(needle))) return 1;
	if (candidates.some((c) => c.includes(needle))) return 2;
	return undefined;
}
