import type { CommandContext } from '../../src/commands/CommandContext';
import type { FrontmatterValue } from '../../src/domain/PropertyDefinition';
import type { MigrationPlan } from '../../src/services/migration/types';
import type { ChoiceItem, EntityPickerOptions, MigrationConfirmation, PickerResult, QuickCreateResult } from '../../src/ui/contracts';
import { EntityType } from '../../src/domain/EntityType';
import { createDefaultPropertyTypes } from '../../src/domain/properties/defaultPropertyTypes';
import { Schema } from '../../src/domain/Schema';
import { DEFAULT_SETTINGS, type SchemaManagerSettings } from '../../src/settings';
import { BaseGenerator } from '../../src/services/BaseGenerator';
import { EntityRepository } from '../../src/services/EntityRepository';
import { EventBus } from '../../src/services/EventBus';
import { MigrationRunner } from '../../src/services/migration/MigrationRunner';
import { LinkInserter } from '../../src/services/LinkInserter';
import { LogLineInserter } from '../../src/services/LogLineInserter';
import { LogTypeRegistry } from '../../src/services/LogTypeRegistry';
import { UndoLog } from '../../src/services/migration/UndoLog';
import { SchemaStore } from '../../src/services/SchemaStore';
import { SchemaRegistry } from '../../src/services/SchemaRegistry';
import { TemplateSync } from '../../src/services/TemplateSync';
import { FixedClock } from '../fakes/FixedClock';
import { InMemoryVault } from '../fakes/InMemoryVault';
import { RecordingNotifier } from '../fakes/RecordingNotifier';

export function bookType(overrides: { templatePath?: string; basePath?: string } = {}): EntityType {
	return new EntityType({
		id: 'book',
		name: 'Book',
		folder: 'Books',
		schema: new Schema(1, [
			{ id: 'p1', key: 'pages', label: 'Pages', typeId: 'number', required: true, options: {} },
			{ id: 'p2', key: 'title', label: 'Title', typeId: 'text', required: false, options: {} },
		]),
		...overrides,
	});
}

export interface CommandFixture {
	readonly clock: FixedClock;
	readonly vault: InMemoryVault;
	readonly notifier: RecordingNotifier;
	readonly events: EventBus;
	readonly templateSync: TemplateSync;
	readonly baseGenerator: BaseGenerator;
	readonly undoLog: UndoLog;
	readonly runner: MigrationRunner;
	readonly context: CommandContext;
	readonly logTypes: LogTypeRegistry;
	readonly opened: string[];
	readonly confirmations: string[];
	readonly script: DialogScript;
	readonly saved: EntityType[];
	readonly clipboard: string[];
	readonly inserted: string[];
	state: { active: string | undefined; answer: boolean; hasEditor: boolean; settings: SchemaManagerSettings; validateError?: string; saveError?: string };
}

/** What the scripted dialogs answer, and what they were asked. Tests mutate it before running a command. */
export interface DialogScript {
	pick: PickerResult | undefined;
	pickOptions: EntityPickerOptions[];
	edit: Record<string, FrontmatterValue> | undefined;
	schemaEdit: (type: EntityType) => EntityType | undefined;
	preview: MigrationConfirmation;
	previewPlans: MigrationPlan[];
	choice: string | undefined;
	choiceItems: ChoiceItem[][];
	prompt: string | undefined;
	promptTitles: string[];
	quick: QuickCreateResult | undefined;
	quickAsked: number;
	logLine: string | undefined;
	logAsked: { typeId: string; noteDate?: string; defaultDate?: string }[];
}

export function createFixture(types: readonly EntityType[] = [bookType()]): CommandFixture {
	const vault = new InMemoryVault();
	const notifier = new RecordingNotifier();
	const events = new EventBus();
	const schemas = new SchemaRegistry(events);
	schemas.load(types);
	const propertyTypes = createDefaultPropertyTypes();
	const templateSync = new TemplateSync(vault.reader, vault.writer, {
		render: async (_type, _name, template) => template,
	});
	const baseGenerator = new BaseGenerator(vault.reader, vault.writer, vault.hiddenStore);
	const clock = new FixedClock(new Date('2026-01-01T00:00:00.000Z'));
	const undoLog = new UndoLog(vault.hiddenStore, clock);
	const runner = new MigrationRunner(vault.frontmatter, undoLog, {
		suppress: <T>(work: () => Promise<T>): Promise<T> => work(),
	});
	const opened: string[] = [];
	const confirmations: string[] = [];
	const state: CommandFixture['state'] = { active: undefined, answer: true, hasEditor: true, settings: { ...DEFAULT_SETTINGS } };
	const script: DialogScript = {
		pick: undefined,
		pickOptions: [],
		edit: undefined,
		schemaEdit: () => undefined,
		preview: { confirmed: true },
		previewPlans: [],
		choice: undefined,
		choiceItems: [],
		prompt: undefined,
		promptTitles: [],
		quick: undefined,
		quickAsked: 0,
		logLine: undefined,
		logAsked: [],
	};
	const saved: EntityType[] = [];
	const store = new SchemaStore(vault.hiddenStore, propertyTypes, notifier);
	const logTypes = new LogTypeRegistry(events);
	const clipboard: string[] = [];
	const inserted: string[] = [];
	const context: CommandContext = {
		schemas,
		propertyTypes,
		repository: new EntityRepository(vault.reader, vault.writer, vault.frontmatter, schemas, propertyTypes),
		templateSync,
		baseGenerator,
		undoLog,
		migrationRunner: runner,
		frontmatter: vault.frontmatter,
		reader: vault.reader,
		notifier,
		settings: () => state.settings,
		confirm: async (message) => {
			confirmations.push(message);
			return state.answer;
		},
		openFile: async (path) => {
			opened.push(path);
		},
		activeFilePath: () => state.active,
		schemaStore: {
			validateForSave: async () => {
				if (state.validateError) throw new Error(state.validateError);
			},
			save: async (type) => {
				if (state.saveError) throw new Error(state.saveError);
				saved.push(type);
			},
			snapshot: (type) => store.snapshot(type),
			restore: async (snapshot) => {
				const type = await store.restore(snapshot);
				saved.push(type);
				return type;
			},
		},
		createLinkInserter: () =>
			new LinkInserter(
				state.hasEditor ? { insertAtCursor: (text) => (inserted.push(text), true) } : undefined,
				{ writeText: async (text) => void clipboard.push(text) },
				notifier,
			),
		logTypes,
		logLineInserter: new LogLineInserter(
			{
				insertAtCursor: (text) => (state.hasEditor ? (inserted.push(text), true) : false),
				insertLineAtCursor: (text) => (state.hasEditor ? (inserted.push(text), true) : false),
				appendToNote: async () => undefined,
			},
			{ writeText: async (text) => void clipboard.push(text) },
			notifier,
		),
		clock,
		dialogs: {
			picker: {
				pick: async (options) => {
					script.pickOptions.push(options);
					return script.pick;
				},
			},
			edit: { edit: async () => script.edit },
			schemaEditor: { edit: async (type) => script.schemaEdit(type) },
			migrationPreview: {
				confirm: async (plan) => {
					script.previewPlans.push(plan);
					return script.preview;
				},
			},
			prompt: {
				prompt: async (title) => {
					script.promptTitles.push(title);
					return script.prompt;
				},
			},
			quickCreate: {
				ask: async () => {
					script.quickAsked++;
					return script.quick;
				},
			},
			logLine: {
				compose: async (type, context) => {
					script.logAsked.push({ typeId: type.id, noteDate: context.noteDate, defaultDate: context.defaultDate });
					return script.logLine;
				},
			},
			choice: {
				choose: async (items) => {
					script.choiceItems.push([...items]);
					return script.choice;
				},
			},
		},
	};
	return { logTypes, clock, vault, notifier, events, templateSync, baseGenerator, undoLog, runner, context, opened, confirmations, state, script, saved, clipboard, inserted };
}
