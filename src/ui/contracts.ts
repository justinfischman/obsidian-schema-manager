import type { EntityRef } from '../domain/EntityRef';
import type { EntityType } from '../domain/EntityType';
import type { FrontmatterValue } from '../domain/PropertyDefinition';
import type { LogType } from '../domain/logs/LogType';
import type { SchemaDiff } from '../domain/SchemaDiff';
import type { MigrationPlan } from '../services/migration/types';
import type { LogLineFormContext } from './state/LogLineFormState';
import type { LogTypeDraft } from './state/LogTypeDraft';
import type { PickerResult, PickerTypeOption } from './state/PickerState';

export type { PickerResult, PickerTypeOption } from './state/PickerState';

/** Options for the entity picker. */
export interface EntityPickerOptions {
	/** Types the user may choose from. A single type skips the type step. */
	readonly types: readonly PickerTypeOption[];
	readonly multiple: boolean;
	/** Show the "Create (name) as Type" row when nothing matches exactly. */
	readonly allowCreate: boolean;
	readonly title?: string;
	/** Text to prefill the search box with; it also filters the first listing. */
	readonly initialQuery?: string;
}

/** Two-step picker (type, then entity). Resolves undefined when cancelled. */
export interface EntityPickerDialog {
	pick(options: EntityPickerOptions): Promise<PickerResult | undefined>;
}

/** Form for the properties of one entity. Resolves coerced values, or undefined when cancelled. */
export interface EntityEditDialog {
	edit(type: EntityType, initial?: Readonly<Record<string, unknown>>): Promise<Record<string, FrontmatterValue> | undefined>;
}

/** Schema editor. Resolves the edited type, or undefined when cancelled. Saving and migrating stay with the caller. */
export interface SchemaEditorDialog {
	edit(type: EntityType): Promise<EntityType | undefined>;
}

export interface MigrationConfirmation {
	readonly confirmed: boolean;
	/** Set when the diff removes properties and the user chose what happens to their values. */
	readonly removedPolicy?: 'keep' | 'delete';
}

/** Shows the migration preview. Destructive diffs require an explicit confirmation here. */
export interface MigrationPreviewDialog {
	confirm(plan: MigrationPlan, diff: SchemaDiff): Promise<MigrationConfirmation>;
}

export interface ChoiceItem {
	readonly id: string;
	readonly label: string;
}

/** Generic pick-one list, for example choosing a type. Resolves the chosen id, or undefined when cancelled. */
export interface ChoiceDialog {
	choose(items: readonly ChoiceItem[], placeholder?: string): Promise<string | undefined>;
}

export interface PromptOptions {
	readonly placeholder?: string;
	readonly initial?: string;
}

/** Asks for one line of text. Resolves the entered text, or undefined when cancelled. */
export interface PromptDialog {
	prompt(title: string, options?: PromptOptions): Promise<string | undefined>;
}

export interface TextAreaOptions {
	readonly description?: string;
	readonly placeholder?: string;
	readonly submitLabel?: string;
}

/** Asks for several lines of text. Resolves the entered text, or undefined when cancelled. */
export interface TextAreaDialog {
	prompt(title: string, options?: TextAreaOptions): Promise<string | undefined>;
}

/** What the quick create input produced: a new entity to make, or an existing one to open. */
export type QuickCreateResult =
	| { readonly kind: 'create'; readonly typeId: string; readonly name: string }
	| { readonly kind: 'open'; readonly ref: EntityRef };

/** One input for `<type>:<name>` with live type and entity suggestions. Resolves undefined when cancelled. */
export interface QuickCreateDialog {
	ask(): Promise<QuickCreateResult | undefined>;
}

/** Form for one log line. Resolves the finished line, or undefined when cancelled. */
export interface LogLineDialog {
	compose(type: LogType, context: LogLineFormContext): Promise<string | undefined>;
}

/** Log type editor. Resolves the validated type built from the draft, or undefined when cancelled. Saving stays with the caller. */
export interface LogTypeEditorDialog {
	edit(draft: LogTypeDraft): Promise<LogType | undefined>;
}
