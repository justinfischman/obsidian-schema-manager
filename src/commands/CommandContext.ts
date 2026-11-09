import type { PropertyTypeRegistry } from '../domain/properties/PropertyTypeRegistry';
import type { FrontmatterEditor } from '../ports/FrontmatterEditor';
import type { Clock } from '../ports/Clock';
import type { FileReader } from '../ports/FileReader';
import type { Notifier } from '../ports/Notifier';
import type { SchemaManagerSettings } from '../settings';
import type { LinkInserter } from '../services/LinkInserter';
import type { LogLineInserter } from '../services/LogLineInserter';
import type { LogTypeRegistry } from '../services/LogTypeRegistry';
import type { SchemaStore } from '../services/SchemaStore';
import type {
	ChoiceDialog,
	EntityEditDialog,
	EntityPickerDialog,
	LogLineDialog,
	MigrationPreviewDialog,
	PromptDialog,
	QuickCreateDialog,
	SchemaEditorDialog,
} from '../ui/contracts';
import type { BaseGenerator } from '../services/BaseGenerator';
import type { EntityRepository } from '../services/EntityRepository';
import type { MigrationRunner } from '../services/migration/MigrationRunner';
import type { UndoLog } from '../services/migration/UndoLog';
import type { SchemaRegistry } from '../services/SchemaRegistry';
import type { TemplateSync } from '../services/TemplateSync';

/** The interactive dialogs commands may open. Implemented by the Obsidian views. */
export interface CommandDialogs {
	readonly picker: EntityPickerDialog;
	readonly edit: EntityEditDialog;
	readonly schemaEditor: SchemaEditorDialog;
	readonly migrationPreview: MigrationPreviewDialog;
	readonly choice: ChoiceDialog;
	readonly prompt: PromptDialog;
	readonly quickCreate: QuickCreateDialog;
	readonly logLine: LogLineDialog;
}

/** Everything a command needs. Built by the composition root; no `obsidian` types. */
export interface CommandContext {
	readonly schemas: SchemaRegistry;
	readonly propertyTypes: PropertyTypeRegistry;
	readonly repository: EntityRepository;
	readonly templateSync: TemplateSync;
	readonly baseGenerator: BaseGenerator;
	readonly undoLog: UndoLog;
	readonly migrationRunner: MigrationRunner;
	/** Read access to frontmatter (used to identify the active note's type). */
	readonly frontmatter: FrontmatterEditor;
	/** Read-only access to note text (used to scan for log lines). */
	readonly reader: FileReader;
	readonly schemaStore: Pick<SchemaStore, 'save' | 'validateForSave' | 'snapshot' | 'restore'>;
	readonly dialogs: CommandDialogs;
	/** Builds an inserter for the editor that is active right now (none: falls back to the clipboard). */
	readonly createLinkInserter: () => LinkInserter;
	readonly logTypes: LogTypeRegistry;
	/** Writes a finished log line at the cursor, or to the clipboard without an editor. */
	readonly logLineInserter: LogLineInserter;
	readonly clock: Clock;
	readonly notifier: Notifier;
	readonly settings: () => SchemaManagerSettings;
	readonly confirm: (message: string) => Promise<boolean>;
	readonly openFile: (path: string) => Promise<void>;
	/** Path of the note being edited, or undefined when none is open. */
	readonly activeFilePath: () => string | undefined;
}

/** Uniform shape of every command. Ids are stable once released. */
export interface Command {
	readonly id: string;
	readonly name: string;
	run(): Promise<void>;
}
