import type { PublicApi } from './api/PublicApi';
import type { UriHandler } from './api/UriHandler';
import { composeApi } from './composeApi';
import { composeLogs } from './composeLogs';
import { MentionResolver } from './services/MentionResolver';
import { composeKeyboard, type KeyboardComposition } from './composeKeyboard';
import { parseYaml, type App } from 'obsidian';
import { BuiltinTemplateEngine } from './adapters/BuiltinTemplateEngine';
import { FlagChangeSuppressor } from './adapters/FlagChangeSuppressor';
import { ObsidianNotifier } from './adapters/ObsidianNotifier';
import { ObsidianVaultGateway } from './adapters/ObsidianVaultGateway';
import { PluginDetector, TEMPLATER_ID } from './adapters/PluginDetector';
import { SystemClock } from './adapters/SystemClock';
import { TemplaterEngine } from './adapters/TemplaterEngine';
import { EditLock } from './commands/EditLock';
import { EntityCreator } from './commands/EntityCreator';
import { EntityTypeEditing } from './commands/EntityTypeEditing';
import { LogTypeEditing } from './commands/LogTypeEditing';
import { CommandRegistry } from './commands/CommandRegistry';
import type { CommandContext } from './commands/CommandContext';
import { createDefaultPropertyTypes } from './domain/properties/defaultPropertyTypes';
import type { EntityType } from './domain/EntityType';
import type { TemplateEngine } from './ports/TemplateEngine';
import type { SchemaManagerSettings } from './settings';
import { BaseGenerator } from './services/BaseGenerator';
import { EntityRepository } from './services/EntityRepository';
import { EntitySuggestions } from './services/EntitySuggestions';
import { EventBus, type Unsubscribe } from './services/EventBus';
import type { SettingsPatch } from './services/SettingsStore';
import { InlineEntityParser } from './services/InlineEntityParser';
import { LinkInserter } from './services/LinkInserter';
import { LogLineInserter } from './services/LogLineInserter';
import { LogQueryBuilder } from './services/LogQueryBuilder';
import { LogQueryCopier } from './services/LogQueryCopier';
import { ObsidianEditorInserter } from './adapters/ObsidianEditorInserter';
import type { LogTypeRegistry } from './services/LogTypeRegistry';
import type { LogTypeStore } from './services/LogTypeStore';
import { MigrationRunner } from './services/migration/MigrationRunner';
import { UndoLog } from './services/migration/UndoLog';
import { SchemaChangeAutomation } from './services/SchemaChangeAutomation';
import { SchemaPorter } from './services/SchemaPorter';
import { SchemaRegistry } from './services/SchemaRegistry';
import { SchemaStore } from './services/SchemaStore';
import { TemplateSync } from './services/TemplateSync';
import { ObsidianDialogs } from './ui/ObsidianDialogs';
import type { EntityTypesSource } from './ui/settings/EntityTypesSection';
import type { LogTypesSource } from './ui/settings/LogTypesSection';
import { SchemaPortFlow, type SchemaPortActions } from './ui/settings/SchemaPortFlow';
import type { MigrationHistoryActions } from './ui/settings/SchemaChangesSection';
import type { StatusSource } from './ui/settings/StatusSection';

export interface Composition {
	readonly commands: CommandRegistry;
	readonly automation: SchemaChangeAutomation;
	/** What the settings tab shows about the running plugin. */
	readonly status: StatusSource;
	/** The entity type list and edit action for the settings tab. */
	readonly entityTypes: EntityTypesSource;
	/** The log type list and add, edit and delete actions for the settings tab. */
	readonly logTypeEditing: LogTypesSource;
	/** Schema export and import for the settings tab. */
	readonly schemaPort: SchemaPortActions;
	/** Clears stored migration undo records for the settings tab. */
	readonly migrationHistory: MigrationHistoryActions;
	/** The surface other plugins call. */
	readonly api: PublicApi;
	/** Handles obsidian://schema-manager requests. */
	readonly uri: UriHandler;
	/** Inline and quick entity creation, and the per-type create commands. */
	readonly keyboard: KeyboardComposition;
	readonly confirm: (message: string) => Promise<boolean>;
	/** Stores and registry for log types. */
	readonly logTypeStore: LogTypeStore;
	readonly logTypes: LogTypeRegistry;
	/** Reads the entity type files, then the log type files, and fills the registries. */
	readonly loadTypes: () => Promise<void>;
}

/** Picks the template engine from the current setting each time it renders. */
class ConfiguredTemplateEngine implements TemplateEngine {
	constructor(
		private readonly settings: () => SchemaManagerSettings,
		private readonly builtin: TemplateEngine,
		private readonly templater: TemplateEngine,
	) {}

	render(entityType: EntityType, name: string, template: string): Promise<string> {
		const engine = this.settings().templateEngine === 'builtin' ? this.builtin : this.templater;
		return engine.render(entityType, name, template);
	}
}

/** Builds every service and adapter once. The only place that knows concrete classes. */
export function compose(
	app: App,
	settings: () => SchemaManagerSettings,
	watchSettings: (listener: (settings: SchemaManagerSettings) => void) => Unsubscribe,
	updateSettings: (patch: SettingsPatch) => Promise<void>,
): Composition {
	const gateway = new ObsidianVaultGateway(app, (text) => parseYaml(text));
	const notifier = new ObsidianNotifier();
	const clock = new SystemClock();
	const suppressor = new FlagChangeSuppressor();
	const events = new EventBus();
	const propertyTypes = createDefaultPropertyTypes();
	const schemas = new SchemaRegistry(events);
	schemas.setRoot(settings().entitiesRoot);
	watchSettings((next) => schemas.setRoot(next.entitiesRoot));
	const schemaStore = new SchemaStore(gateway.hiddenStore, propertyTypes, notifier);
	const logs = composeLogs(gateway.hiddenStore, propertyTypes, events, schemas, notifier);
	const repository = new EntityRepository(gateway.reader, gateway.writer, gateway.frontmatter, schemas, propertyTypes);

	const builtin = new BuiltinTemplateEngine(clock);
	const detector = new PluginDetector(app);
	const templater = new TemplaterEngine(detector, (path) => app.vault.getFileByPath(path), builtin, notifier);
	const engine = new ConfiguredTemplateEngine(settings, builtin, templater);
	const templateSync = new TemplateSync(gateway.reader, gateway.writer, engine);
	const baseGenerator = new BaseGenerator(gateway.reader, gateway.writer, gateway.hiddenStore, settings().entityTypeKey);

	const undoLog = new UndoLog(gateway.hiddenStore, clock);
	const migrationRunner = new MigrationRunner(gateway.frontmatter, undoLog, suppressor);

	const parser = new InlineEntityParser(() => schemas.list());
	const suggestions = new EntitySuggestions();
	let counter = 0;
	const newId = (): string => `p${Date.now().toString(36)}${(counter++).toString(36)}`;
	const dialogs = new ObsidianDialogs({
		app,
		propertyTypes,
		find: (typeId, query) => repository.find(typeId, query),
		list: (typeId) => repository.list(typeId),
		parser,
		suggestions,
		targets: () => schemas.list().map((type) => ({ id: type.id, name: type.name, folder: type.vaultFolder })),
		newId,
		removedPolicy: () => settings().removedPropertyPolicy,
	});

	const lineWriter = new ObsidianEditorInserter(() => app.workspace.activeEditor?.editor, gateway.reader, gateway.writer);
	const context: CommandContext = {
		schemas,
		propertyTypes,
		repository,
		templateSync,
		baseGenerator,
		undoLog,
		migrationRunner,
		frontmatter: gateway.frontmatter,
		reader: gateway.reader,
		schemaStore,
		dialogs,
		createLinkInserter: () => {
			const editor = app.workspace.activeEditor?.editor;
			return new LinkInserter(
				editor === undefined
					? undefined
					: {
							insertAtCursor: (text) => {
								editor.replaceSelection(text);
								return true;
							},
						},
				{ writeText: (text) => navigator.clipboard.writeText(text) },
				notifier,
			);
		},
		logTypes: logs.logTypes,
		logLineInserter: new LogLineInserter(
			lineWriter,
			{ writeText: (text) => navigator.clipboard.writeText(text) },
			notifier,
		),
		clock,
		notifier,
		settings,
		confirm: async (message) =>
			(await dialogs.choice.choose(
				[
					{ id: 'yes', label: 'Yes' },
					{ id: 'no', label: 'No' },
				],
				message,
			)) === 'yes',
		openFile: async (path) => {
			const file = app.vault.getFileByPath(path);
			if (file === null) {
				notifier.error(`Cannot open ${path}: file not found`);
				return;
			}
			await app.workspace.getLeaf(false).openFile(file);
		},
		activeFilePath: () => app.workspace.getActiveFile()?.path,
	};

	const creator = new EntityCreator(context);
	const keyboard = composeKeyboard({ context, events, parser, suggestions, creator, watchSettings, updateSettings });

	const automation = new SchemaChangeAutomation(events, templateSync, baseGenerator, notifier, () => ({
		syncTemplatesOnChange: settings().syncTemplatesOnChange,
		regenerateBasesOnChange: settings().regenerateBasesOnChange,
	}));

	const lock = EditLock.for(context);
	const schemaPort = new SchemaPortFlow({
		porter: new SchemaPorter(schemaStore, schemas, logs.logTypePorter),
		entityTypeCount: () => schemas.list().length,
		logTypeCount: () => logs.logTypes.list().length,
		copy: (text) => navigator.clipboard.writeText(text),
		textArea: dialogs.textArea,
		confirm: context.confirm,
		notifier,
		exclusive: (work) => lock.run(context, work),
	});
	const entityTypes: EntityTypesSource = {
		rows: () =>
			schemas.list().map((type) => ({
				id: type.id,
				name: type.name,
				folder: type.vaultFolder,
				propertyCount: type.schema.properties.length,
			})),
		edit: async (id) => {
			const type = schemas.get(id);
			if (type) await lock.run(context, () => new EntityTypeEditing(context).edit(type));
		},
	};

	const logTypeEditing = new LogTypeEditing({
		store: logs.logTypeStore,
		registry: logs.logTypes,
		editor: dialogs.logTypeEditor,
		notifier,
		confirm: context.confirm,
		newId,
	});
	const queryCopier = new LogQueryCopier(
		logs.logTypes,
		new LogQueryBuilder(),
		{ writeText: (text) => navigator.clipboard.writeText(text) },
		notifier,
	);
	const logTypeSource: LogTypesSource = {
		copyQuery: (id) => queryCopier.copy(id),
		rows: () =>
			logs.logTypes.list().map((type) => ({
				id: type.id,
				name: type.name,
				isTask: type.isTask,
				fieldCount: type.schema.properties.length,
			})),
		create: async () => void (await lock.run(context, () => logTypeEditing.create())),
		edit: async (id) => void (await lock.run(context, () => logTypeEditing.edit(id))),
		remove: async (id) => void (await lock.run(context, () => logTypeEditing.remove(id))),
	};

	const { api, uri } = composeApi({
		logTypes: logs.logTypes,
		propertyTypes,
		lineWriter,
		activeFilePath: context.activeFilePath,
		picker: dialogs.picker,
		repository,
		schemas,
		templates: templateSync,
		mentions: new MentionResolver(schemas, repository),
		settings,
		notifier,
		confirm: context.confirm,
		openFile: context.openFile,
		editSchema: (id) => entityTypes.edit(id),
	});

	return {
		api,
		uri,
		commands: new CommandRegistry(context, creator),
		keyboard,
		automation,
		entityTypes,
		logTypeEditing: logTypeSource,
		schemaPort,
		migrationHistory: undoLog,
		confirm: context.confirm,
		status: { typeCount: () => schemas.list().length, templaterEnabled: () => detector.isEnabled(TEMPLATER_ID) },
		logTypeStore: logs.logTypeStore,
		logTypes: logs.logTypes,
		loadTypes: async () => {
			schemas.load(await schemaStore.loadAll());
			await logs.loadLogTypes();
		},
	};
}
