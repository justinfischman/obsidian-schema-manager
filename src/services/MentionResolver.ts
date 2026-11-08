import type { EntityRef } from '../domain/EntityRef';
import type { EntityType } from '../domain/EntityType';
import { UnknownEntityTypeError } from './EntityRepository';

/** One entity named in a piece of text. `start`/`end` are offsets into that text. */
export interface Mention {
	readonly typeId: string;
	readonly ref: EntityRef;
	/** The text as written, which may differ in case from the entity name or alias. */
	readonly matched: string;
	readonly start: number;
	readonly end: number;
}

/** The schemas the resolver reads. Satisfied by `SchemaRegistry`. */
export interface MentionSchemas {
	list(): readonly EntityType[];
}

/** The entity lookups the resolver needs. Satisfied by `EntityRepository`. */
export interface MentionRepository {
	list(typeId: string): Promise<EntityRef[]>;
	aliasesOf(path: string): Promise<string[]>;
}

interface Candidate {
	readonly typeId: string;
	readonly ref: EntityRef;
	/** Lowercased name or alias. */
	readonly term: string;
}

const MIN_LENGTH = 3;
const WORD_CHAR = /[\p{L}\p{N}]/u;

function isWordChar(char: string | undefined): boolean {
	return char !== undefined && WORD_CHAR.test(char);
}

/** Finds which entities a text mentions, by name or alias, reading only the schemas' own folders. */
export class MentionResolver {
	constructor(
		private readonly schemas: MentionSchemas,
		private readonly repository: MentionRepository,
	) {}

	/** Whole-word, case-insensitive mentions. The longest candidate claims a span first; none overlap. */
	async resolve(text: string, typeIds?: readonly string[]): Promise<Mention[]> {
		const candidates = (await this.candidates(this.typesFor(typeIds))).sort(
			(a, b) => b.term.length - a.term.length,
		);
		const lower = text.toLowerCase();
		const claimed: Mention[] = [];
		for (const candidate of candidates) {
			for (const start of occurrences(text, lower, candidate.term)) {
				const end = start + candidate.term.length;
				if (claimed.some((m) => start < m.end && m.start < end)) continue;
				claimed.push({
					typeId: candidate.typeId,
					ref: candidate.ref,
					matched: text.slice(start, end),
					start,
					end,
				});
			}
		}
		return claimed.sort((a, b) => a.start - b.start);
	}

	private typesFor(typeIds?: readonly string[]): readonly EntityType[] {
		const all = this.schemas.list();
		if (typeIds === undefined) return all;
		for (const id of typeIds) {
			if (!all.some((type) => type.id === id)) throw new UnknownEntityTypeError(id);
		}
		return all.filter((type) => typeIds.includes(type.id));
	}

	private async candidates(types: readonly EntityType[]): Promise<Candidate[]> {
		const found: Candidate[] = [];
		for (const type of types) {
			for (const ref of await this.repository.list(type.id)) {
				const terms = [ref.name.toLowerCase(), ...(await this.repository.aliasesOf(ref.path))];
				for (const term of new Set(terms)) {
					if (term.length >= MIN_LENGTH) found.push({ typeId: type.id, ref, term });
				}
			}
		}
		return found;
	}
}

/** Start offsets where `term` appears in `lower` with no letter or digit on either side. */
function occurrences(text: string, lower: string, term: string): number[] {
	const starts: number[] = [];
	// Lowercasing can change length for a few characters; offsets would then not map to `text`.
	if (lower.length !== text.length) return starts;
	for (let at = lower.indexOf(term); at !== -1; at = lower.indexOf(term, at + 1)) {
		if (!isWordChar(text[at - 1]) && !isWordChar(text[at + term.length])) starts.push(at);
	}
	return starts;
}
