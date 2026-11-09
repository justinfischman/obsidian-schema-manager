import type { LogType } from '../domain/logs/LogType';
import type { EventBus } from './EventBus';

/** In-memory log types. Publishes "log-types-loaded" and "log-types-changed". */
export class LogTypeRegistry {
	private readonly types = new Map<string, LogType>();

	constructor(private readonly events: EventBus) {}

	/** Replaces the whole set, for example after loading from disk. */
	load(types: readonly LogType[]): void {
		this.types.clear();
		for (const type of types) this.types.set(type.id, type);
		this.events.emit('log-types-loaded', { count: this.types.size });
	}

	get(id: string): LogType | undefined {
		return this.types.get(id);
	}

	list(): readonly LogType[] {
		return [...this.types.values()].sort((a, b) => a.name.localeCompare(b.name));
	}

	/** Adds or replaces a type. */
	set(type: LogType): void {
		this.types.set(type.id, type);
		this.events.emit('log-types-changed', { count: this.types.size });
	}

	remove(id: string): boolean {
		const removed = this.types.delete(id);
		if (removed) this.events.emit('log-types-changed', { count: this.types.size });
		return removed;
	}
}
