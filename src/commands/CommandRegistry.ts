import { CreateEntityCommand } from './createEntity';
import { EntityCreator } from './EntityCreator';
import { QuickCreateEntityCommand } from './quickCreateEntity';
import type { Command, CommandContext } from './CommandContext';
import { EditEntityTypeCommand } from './editEntityType';
import { InsertEntityLinkCommand } from './insertEntityLink';
import { InsertLogLineCommand } from './insertLogLine';
import { ManageEntityTypesCommand } from './manageEntityTypes';
import { OpenBaseCommand } from './openBase';
import { OpenEntityBaseCommand } from './openEntityBase';
import { OpenEntityCommand } from './openEntity';
import { RegenerateBasesCommand } from './regenerateBases';
import { SyncTemplatesCommand } from './syncTemplates';
import { UndoLastMigrationCommand } from './undoLastMigration';
import { ValidateEntitiesCommand } from './validateEntities';
import { ValidateLogLinesCommand } from './validateLogLines';

/** The part of an Obsidian plugin the registry needs; keeps this module free of `obsidian`. */
export interface CommandHost {
	addCommand(command: { id: string; name: string; callback: () => void }): unknown;
}

/** Builds every command from one context and registers them with a plugin. */
export class CommandRegistry {
	constructor(
		private readonly context: CommandContext,
		private readonly creator: EntityCreator = new EntityCreator(context),
	) {}

	commands(): readonly Command[] {
		const c = this.context;
		return [
			new OpenEntityCommand(c),
			new InsertEntityLinkCommand(c),
			new InsertLogLineCommand(c),
			new CreateEntityCommand(c, this.creator),
			new QuickCreateEntityCommand(c, this.creator),
			new EditEntityTypeCommand(c),
			new ManageEntityTypesCommand(c),
			new SyncTemplatesCommand(c),
			new RegenerateBasesCommand(c),
			new OpenBaseCommand(c),
			new OpenEntityBaseCommand(c),
			new ValidateEntitiesCommand(c),
				new ValidateLogLinesCommand(c),
			new UndoLastMigrationCommand(c),
		];
	}

	register(host: CommandHost): void {
		for (const command of this.commands()) {
			host.addCommand({
				id: command.id,
				name: command.name,
				callback: () => {
					void command.run().catch((error: unknown) => {
						this.context.notifier.error(error instanceof Error ? error.message : String(error));
					});
				},
			});
		}
	}
}
