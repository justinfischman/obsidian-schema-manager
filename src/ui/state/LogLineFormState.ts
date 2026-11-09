import { EntityType } from '../../domain/EntityType';
import type { FrontmatterValue } from '../../domain/PropertyDefinition';
import type { PropertyTypeRegistry } from '../../domain/properties/PropertyTypeRegistry';
import { LogLineFormatter } from '../../domain/logs/LogLineFormatter';
import type { LogType } from '../../domain/logs/LogType';
import { FormState, type FormField } from './FormState';

/** What the modal knows about the place the line goes to. */
export interface LogLineFormContext {
	/** Date of the daily note the line goes into; then the form asks for no date. */
	readonly noteDate?: string;
	/** Date the date input starts with (today) when the type and the note supply none. */
	readonly defaultDate?: string;
	/** Text the description input starts with, for example typed after the inline log trigger. */
	readonly description?: string;
}

export type LogLineSubmitResult =
	| { readonly ok: true; readonly line: string }
	| { readonly ok: false; readonly errors: Readonly<Record<string, string>> };

/** The description, date and checkbox inputs that sit next to the schema fields. */
export interface LogLineHeadFields {
	readonly descriptionLabel: string;
	readonly description: string;
	/** Date input; absent when the type's own date field or the note supplies the date. */
	readonly date?: string;
	/** Checkbox state; absent for types that are not tasks. */
	readonly checked?: boolean;
}

/**
 * Form state of one log line: a `FormState` for the schema fields plus the description, an optional
 * ISO date and the task checkbox. The line itself is built by `LogLineFormatter`, so the form accepts
 * exactly what the formatter accepts.
 */
export class LogLineFormState {
	private readonly form: FormState;
	private description: string;
	private date: string;
	private checked = false;
	private errorsByKey: Record<string, string> = {};

	constructor(
		private readonly type: LogType,
		registry: PropertyTypeRegistry,
		private readonly context: LogLineFormContext = {},
		private readonly formatter: LogLineFormatter = new LogLineFormatter(registry),
	) {
		this.form = new FormState(
			new EntityType({ id: type.id, name: type.name, folder: '', schema: type.schema }),
			registry,
		);
		this.date = context.defaultDate ?? '';
		this.description = context.description ?? '';
	}

	head(): LogLineHeadFields {
		return {
			descriptionLabel: this.type.descriptionLabel,
			description: this.description,
			...(this.asksForDate() ? { date: this.date } : {}),
			...(this.type.isTask ? { checked: this.checked } : {}),
		};
	}

	fields(): readonly FormField[] {
		return this.form.fields();
	}

	/** The message for a key (`description`, `date`, or a schema field key), if the last submit failed on it. */
	error(key: string): string | null {
		return this.errorsByKey[key] ?? null;
	}

	/** Messages of the last submit that no schema field row shows: description, date, and formatter-only problems. */
	headErrors(): readonly string[] {
		const shown = new Set(this.form.fields().filter((field) => field.error !== null).map((field) => field.key));
		return Object.entries(this.errorsByKey)
			.filter(([key]) => !shown.has(key))
			.map(([, message]) => message);
	}

	setDescription(text: string): void {
		this.description = text;
		delete this.errorsByKey['description'];
	}

	setDate(text: string): void {
		this.date = text;
	}

	setChecked(checked: boolean): void {
		this.checked = checked;
	}

	setValue(key: string, raw: FrontmatterValue): void {
		this.form.setValue(key, raw);
		delete this.errorsByKey[key];
	}

	submit(): LogLineSubmitResult {
		const formResult = this.form.submit();
		const values: Record<string, FrontmatterValue> = {};
		for (const field of this.form.fields()) values[field.key] = field.raw;
		const date = this.asksForDate() ? this.date.trim() : '';
		const result = this.formatter.format(this.type, {
			description: this.description,
			values,
			...(date === '' ? {} : { date }),
			...(this.context.noteDate === undefined ? {} : { noteDate: this.context.noteDate }),
			...(this.type.isTask ? { checked: this.checked } : {}),
		});
		const errors: Record<string, string> = {};
		if (!result.ok) {
			for (const error of result.errors) errors[error.key] = error.message;
		}
		if (!formResult.ok) Object.assign(errors, formResult.errors);
		this.errorsByKey = errors;
		return result.ok && formResult.ok ? { ok: true, line: result.line } : { ok: false, errors };
	}

	private asksForDate(): boolean {
		return this.type.dateKey === undefined && this.context.noteDate === undefined;
	}
}
