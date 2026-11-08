import type { EntityType } from '../domain/EntityType';
import type { SchemaDiff } from '../domain/SchemaDiff';

export interface SchemaChangedEvent {
	readonly entityType: EntityType;
	readonly diff: SchemaDiff;
}

/** Events the services publish. Add a line here for each new event. */
export interface SchemaManagerEvents {
	'schema-changed': SchemaChangedEvent;
	'types-loaded': { readonly count: number };
	/** A type was added, replaced or removed (including renames). */
	'types-changed': { readonly count: number };
	'log-types-loaded': { readonly count: number };
	/** A log type was added, replaced or removed. */
	'log-types-changed': { readonly count: number };
}

export type EventName = keyof SchemaManagerEvents;
export type EventHandler<K extends EventName> = (payload: SchemaManagerEvents[K]) => void;
export type Unsubscribe = () => void;

/** Typed publish/subscribe. A throwing handler never stops the others. */
export class EventBus {
	private readonly handlers = new Map<EventName, Set<EventHandler<never>>>();

	on<K extends EventName>(name: K, handler: EventHandler<K>): Unsubscribe {
		const set = this.handlers.get(name) ?? new Set<EventHandler<never>>();
		set.add(handler);
		this.handlers.set(name, set);
		return () => {
			set.delete(handler);
		};
	}

	emit<K extends EventName>(name: K, payload: SchemaManagerEvents[K]): void {
		const set = this.handlers.get(name);
		if (!set) return;
		for (const handler of [...set]) {
			try {
				(handler as EventHandler<K>)(payload);
			} catch (error) {
				console.error(`Schema Manager: handler for "${name}" failed`, error);
			}
		}
	}
}
