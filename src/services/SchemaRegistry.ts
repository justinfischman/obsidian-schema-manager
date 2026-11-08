import type { EntityType } from '../domain/EntityType';
import type { EventBus } from './EventBus';

/** In-memory entity types. Replacing a type whose schema differs emits "schema-changed". */
export class SchemaRegistry {
	private readonly types = new Map<string, EntityType>();

	private root = '';

	constructor(private readonly events: EventBus) {}

	/** The vault folder that contains every type folder; blank for the vault root. */
	entitiesRoot(): string {
		return this.root;
	}

	/** Places every type inside `root`. Emits "types-changed" when the root differs; no schema events. */
	setRoot(root: string): void {
		if (root === this.root) return;
		this.root = root;
		for (const [id, type] of this.types) this.types.set(id, type.withRoot(root));
		this.events.emit('types-changed', { count: this.types.size });
	}

	/** Replaces the whole set, for example after loading from disk. Emits no schema events. */
	load(types: readonly EntityType[]): void {
		this.types.clear();
		for (const type of types) this.types.set(type.id, type.withRoot(this.root));
		this.events.emit('types-loaded', { count: this.types.size });
	}

	get(id: string): EntityType | undefined {
		return this.types.get(id);
	}

	list(): readonly EntityType[] {
		return [...this.types.values()].sort((a, b) => a.name.localeCompare(b.name));
	}

	/** Adds or replaces a type. Returns nothing; subscribers learn of schema changes by event. */
	set(type: EntityType): void {
		const previous = this.types.get(type.id);
		const placed = type.withRoot(this.root);
		this.types.set(type.id, placed);
		this.events.emit('types-changed', { count: this.types.size });
		if (!previous) return;
		const diff = previous.schema.diff(type.schema);
		if (!diff.isEmpty()) this.events.emit('schema-changed', { entityType: placed, diff });
	}

	remove(id: string): boolean {
		const removed = this.types.delete(id);
		if (removed) this.events.emit('types-changed', { count: this.types.size });
		return removed;
	}
}
