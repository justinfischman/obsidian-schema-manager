import { EntityRef } from '../domain/EntityRef';
import type { EntityType } from '../domain/EntityType';
import type { SchemaRegistry } from './SchemaRegistry';

/** Narrow lookup the resolver needs; an entity repository satisfies it. */
export interface EntityLookup {
	findExact(typeId: string, name: string): Promise<EntityRef | undefined>;
}

export type ResolveResult =
	| { readonly kind: 'open'; readonly ref: EntityRef }
	| { readonly kind: 'create'; readonly entityType: EntityType; readonly name: string }
	| { readonly kind: 'invalid'; readonly reason: string };

/** Turns `Type: Name` text into an open, create or invalid decision. Creates nothing. */
export class EntityResolver {
	constructor(
		private readonly registry: SchemaRegistry,
		private readonly lookup: EntityLookup,
	) {}

	async resolve(text: string): Promise<ResolveResult> {
		const colon = text.indexOf(':');
		if (colon === -1) return { kind: 'invalid', reason: 'Use the form "Type: Name".' };
		const typeText = text.slice(0, colon).trim();
		const name = text.slice(colon + 1).trim();
		const entityType = this.findType(typeText);
		if (!entityType) return { kind: 'invalid', reason: `Unknown type "${typeText}".` };
		if (name === '') return { kind: 'invalid', reason: 'The name is empty.' };
		const ref = await this.lookup.findExact(entityType.id, name);
		return ref ? { kind: 'open', ref } : { kind: 'create', entityType, name };
	}

	private findType(text: string): EntityType | undefined {
		const wanted = text.toLowerCase();
		if (wanted === '') return undefined;
		const types = this.registry.list();
		return (
			types.find((t) => t.id.toLowerCase() === wanted) ??
			types.find((t) => t.name.toLowerCase() === wanted)
		);
	}
}
