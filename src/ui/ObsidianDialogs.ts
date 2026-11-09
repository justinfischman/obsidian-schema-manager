import type { App } from 'obsidian';
import type { LogType } from '../domain/logs/LogType';
import type { EntityRef } from '../domain/EntityRef';
import type { EntityType } from '../domain/EntityType';
import type { SchemaDiff } from '../domain/SchemaDiff';
import type { PropertyTypeRegistry } from '../domain/properties/PropertyTypeRegistry';
import type { MigrationPlan } from '../services/migration/types';
import type {
	ChoiceDialog,
	ChoiceItem,
	EntityEditDialog,
	EntityPickerDialog,
	EntityPickerOptions,
	LogLineDialog,
	LogTypeEditorDialog,
	MigrationConfirmation,
	MigrationPreviewDialog,
	PromptDialog,
	QuickCreateDialog,
	SchemaEditorDialog,
	TextAreaDialog,
} from './contracts';
import type { EntitySuggestions } from '../services/EntitySuggestions';
import type { InlineEntityParser } from '../services/InlineEntityParser';
import type { SchemaEditorTarget } from './SchemaEditorModal';
import type { LogLineFormContext } from './state/LogLineFormState';
import type { LogTypeDraft } from './state/LogTypeDraft';
import type { PickerResult } from './state/PickerState';

export type RemovedPolicySetting = 'keep' | 'delete' | 'ask';

export interface ObsidianDialogDeps {
	readonly app: App;
	readonly propertyTypes: PropertyTypeRegistry;
	readonly find: (typeId: string, query: string) => Promise<readonly EntityRef[]>;
	readonly list: (typeId: string) => Promise<readonly EntityRef[]>;
	/** Entity types an entity reference property may target. */
	readonly targets: () => readonly SchemaEditorTarget[];
	/** Reads `type:name` for the quick create dialog. */
	readonly parser: InlineEntityParser;
	readonly suggestions: EntitySuggestions;
	readonly newId: () => string;
	readonly removedPolicy: () => RemovedPolicySetting;
}

/**
 * Opens a fresh single-use modal per call. Each modal module is imported on first use,
 * so none of the view code loads at startup.
 */
export class ObsidianDialogs {
	readonly picker: EntityPickerDialog = {
		pick: async (options: EntityPickerOptions): Promise<PickerResult | undefined> => {
			const { EntityPickerModal } = await import('./EntityPickerModal');
			return new EntityPickerModal(this.deps.app, { find: this.deps.find }).pick(options);
		},
	};

	readonly edit: EntityEditDialog = {
		edit: async (type: EntityType, initial?: Readonly<Record<string, unknown>>) => {
			const [{ EntityEditModal }, { createFieldRenderers }] = await Promise.all([
				import('./EntityEditModal'),
				import('./fields/createFieldRenderers'),
			]);
			const modal = new EntityEditModal(this.deps.app, this.deps.propertyTypes, createFieldRenderers(this.deps.list, this.deps.app));
			return modal.edit(type, initial);
		},
	};

	readonly schemaEditor: SchemaEditorDialog = {
		edit: async (type: EntityType) => {
			const { SchemaEditorModal } = await import('./SchemaEditorModal');
			return new SchemaEditorModal(this.deps.app, this.deps.propertyTypes, this.deps.newId, this.deps.targets()).edit(type);
		},
	};

	readonly migrationPreview: MigrationPreviewDialog = {
		confirm: async (plan: MigrationPlan, diff: SchemaDiff): Promise<MigrationConfirmation> => {
			const { MigrationPreviewModal } = await import('./MigrationPreviewModal');
			return new MigrationPreviewModal(this.deps.app, this.deps.removedPolicy()).confirm(plan, diff);
		},
	};

	readonly choice: ChoiceDialog = {
		choose: async (items: readonly ChoiceItem[], placeholder?: string) => {
			const { ChoiceModal } = await import('./ChoiceModal');
			return new ChoiceModal(this.deps.app).choose(items, placeholder);
		},
	};

	readonly prompt: PromptDialog = {
		prompt: async (title, options) => {
			const { PromptModal } = await import('./PromptModal');
			return new PromptModal(this.deps.app).prompt(title, options);
		},
	};

	readonly quickCreate: QuickCreateDialog = {
		ask: async () => {
			const { QuickCreateModal } = await import('./QuickCreateModal');
			const { parser, suggestions, targets, list } = this.deps;
			return new QuickCreateModal(this.deps.app, { parser, suggestions, types: targets, list }).ask();
		},
	};

	readonly logLine: LogLineDialog = {
		compose: async (type: LogType, context: LogLineFormContext) => {
			const [{ LogLineModal }, { createFieldRenderers }] = await Promise.all([
				import('./LogLineModal'),
				import('./fields/createFieldRenderers'),
			]);
			return new LogLineModal(this.deps.app, this.deps.propertyTypes, createFieldRenderers(this.deps.list, this.deps.app)).compose(type, context);
		},
	};

	readonly logTypeEditor: LogTypeEditorDialog = {
		edit: async (draft: LogTypeDraft) => {
			const { LogTypeEditorModal } = await import('./LogTypeEditorModal');
			return new LogTypeEditorModal(this.deps.app, this.deps.propertyTypes, this.deps.targets()).edit(draft);
		},
	};

	readonly textArea: TextAreaDialog = {
		prompt: async (title, options) => {
			const { TextAreaModal } = await import('./TextAreaModal');
			return new TextAreaModal(this.deps.app).prompt(title, options);
		},
	};

	constructor(private readonly deps: ObsidianDialogDeps) {}
}
