import { CreateTypedEntityCommand } from './createTypedEntity';
import type { CommandContext } from './CommandContext';
import type { EntityCreator } from './EntityCreator';

/** The part of an Obsidian plugin the sync needs; keeps this module free of `obsidian`. */
export interface TypeCommandHost {
	addCommand(command: { id: string; name: string; callback: () => void }): unknown;
	removeCommand(id: string): void;
}

/**
 * Keeps one "Create <Type name>" command per opted-in type registered, and no others.
 * Call `sync` whenever the opted-in ids or the entity types change; it is idempotent.
 */
export class TypeCommandSync {
	/** Command id to the name it was registered with. */
	private readonly registered = new Map<string, string>();

	constructor(
		private readonly host: TypeCommandHost,
		private readonly context: CommandContext,
		private readonly creator: EntityCreator,
	) {}

	/** Ids of the commands currently registered. */
	get commandIds(): readonly string[] {
		return [...this.registered.keys()];
	}

	sync(): void {
		const wanted = new Map<string, CreateTypedEntityCommand>();
		for (const typeId of this.context.settings().typeCommandIds) {
			const type = this.context.schemas.get(typeId);
			if (!type) continue;
			const command = new CreateTypedEntityCommand(type.id, type.name, this.context, this.creator);
			wanted.set(command.id, command);
		}
		for (const id of [...this.registered.keys()]) {
			if (wanted.get(id)?.name === this.registered.get(id)) continue;
			this.host.removeCommand(id);
			this.registered.delete(id);
		}
		for (const [id, command] of wanted) {
			if (this.registered.has(id)) continue;
			this.registered.set(id, command.name);
			this.host.addCommand({
				id,
				name: command.name,
				callback: () => {
					void command.run().catch((error: unknown) => {
						this.context.notifier.error(error instanceof Error ? error.message : String(error));
					});
				},
			});
		}
	}

	/** Removes every command this sync registered, for unload. */
	clear(): void {
		for (const id of this.registered.keys()) this.host.removeCommand(id);
		this.registered.clear();
	}
}
