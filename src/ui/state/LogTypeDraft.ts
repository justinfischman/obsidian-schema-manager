import type { PropertyDefinition } from '../../domain/PropertyDefinition';
import { Schema } from '../../domain/Schema';
import { LogType } from '../../domain/logs/LogType';
import { SchemaDraft } from './SchemaDraft';

const DATE_TYPE_IDS: readonly string[] = ['date', 'datetime'];
const FIRST_SCHEMA_VERSION = 1;

export type LogTypeDraftResult =
	| { readonly ok: true; readonly type: LogType }
	| { readonly ok: false; readonly errors: readonly string[] };

/**
 * Editable copy of a log type. A draft made without a source is a new type: its id and `isTask` can be
 * set. A draft of an existing type keeps its id and `isTask` for good, because old lines were written
 * with them. Fields are edited through `fields`; every rule of the log type itself is applied by `validate`.
 */
export class LogTypeDraft {
	readonly fields: SchemaDraft;
	readonly isNew: boolean;
	private currentId: string;
	private currentName: string;
	private task: boolean;
	private tag: boolean;
	private date: string | undefined;
	private readonly descriptionLabel: string | undefined;
	private readonly version: number;

	/** `newId` supplies field ids; `takenIds` are the ids of the other log types (only checked for a new type). */
	constructor(
		source: LogType | undefined,
		newId: () => string,
		private readonly takenIds: readonly string[] = [],
	) {
		this.isNew = source === undefined;
		this.currentId = source?.id ?? '';
		this.currentName = source?.name ?? '';
		this.task = source?.isTask ?? false;
		this.tag = source?.addTag ?? false;
		this.date = source?.dateKey;
		this.descriptionLabel = source?.descriptionLabel;
		this.version = source?.schema.version ?? FIRST_SCHEMA_VERSION;
		// Inline field keys follow the log type's own rules (checked by `validate`), not the frontmatter ones.
		this.fields = new SchemaDraft(source?.schema ?? new Schema(this.version, []), newId, () => undefined);
	}

	get id(): string {
		return this.currentId;
	}

	get name(): string {
		return this.currentName;
	}

	get isTask(): boolean {
		return this.task;
	}

	get addTag(): boolean {
		return this.tag;
	}

	get dateKey(): string | undefined {
		return this.date;
	}

	/** False once the type exists: lines already written do not change when `isTask` does. */
	get canEditIsTask(): boolean {
		return this.isNew;
	}

	/** False once the type exists: its id is in every line and in the file name. */
	get canEditId(): boolean {
		return this.isNew;
	}

	/** Returns false and changes nothing when the id is locked. */
	setId(id: string): boolean {
		if (!this.canEditId) return false;
		this.currentId = id.trim();
		return true;
	}

	setName(name: string): void {
		this.currentName = name;
	}

	/** Returns false and changes nothing when the type already exists. */
	setIsTask(isTask: boolean): boolean {
		if (!this.canEditIsTask) return false;
		this.task = isTask;
		return true;
	}

	setAddTag(addTag: boolean): void {
		this.tag = addTag;
	}

	/** An empty or undefined key means the date comes from the note or the fallback. */
	setDateKey(key: string | undefined): void {
		this.date = key === undefined || key === '' ? undefined : key;
	}

	/** The fields that can name the line's date. */
	dateFieldChoices(): readonly PropertyDefinition[] {
		return this.fields.properties().filter((field) => DATE_TYPE_IDS.includes(field.typeId) && field.key.trim() !== '');
	}

	/** Builds the log type, or lists everything wrong with the draft. Never throws. */
	validate(): LogTypeDraftResult {
		const errors: string[] = [];
		if (this.isNew && this.takenIds.includes(this.currentId)) {
			errors.push(`A log type with id "${this.currentId}" already exists`);
		}
		for (const problem of this.fields.problems()) errors.push(problem.message);
		if (errors.length > 0) return { ok: false, errors };
		try {
			const type = new LogType({
				id: this.currentId,
				name: this.currentName.trim(),
				isTask: this.task,
				addTag: this.tag,
				dateKey: this.date,
				descriptionLabel: this.descriptionLabel,
				schema: this.fields.toSchema(),
			});
			return { ok: true, type };
		} catch (error) {
			return { ok: false, errors: [error instanceof Error ? error.message : String(error)] };
		}
	}
}
