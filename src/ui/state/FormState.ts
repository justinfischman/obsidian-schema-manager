import type { EntityType } from '../../domain/EntityType';
import type { FrontmatterValue, PropertyDefinition } from '../../domain/PropertyDefinition';
import type { FieldDescriptor } from '../../domain/properties/PropertyType';
import type { PropertyTypeRegistry } from '../../domain/properties/PropertyTypeRegistry';

/** One form field as the view renders it. */
export interface FormField {
	readonly key: string;
	readonly label: string;
	readonly required: boolean;
	readonly descriptor: FieldDescriptor;
	readonly raw: FrontmatterValue;
	readonly error: string | null;
}

export type FormSubmitResult =
	| { readonly ok: true; readonly values: Record<string, FrontmatterValue> }
	| { readonly ok: false; readonly errors: Readonly<Record<string, string>> };

interface FieldEntry {
	readonly definition: PropertyDefinition;
	readonly descriptor: FieldDescriptor;
	raw: FrontmatterValue;
	error: string | null;
}

/** Form generated from an entity type's schema. Raw values are what the user typed; submit coerces them. */
export class FormState {
	private readonly entries: FieldEntry[];

	constructor(
		type: EntityType,
		private readonly registry: PropertyTypeRegistry,
		initial: Readonly<Record<string, unknown>> = {},
	) {
		this.entries = type.schema.properties.map((definition) => {
			const propertyType = registry.get(definition.typeId);
			const raw =
				initial[definition.key] === undefined
					? propertyType.defaultValue(definition)
					: (initial[definition.key] as FrontmatterValue);
			return { definition, descriptor: propertyType.fieldDescriptor(definition), raw, error: null };
		});
	}

	fields(): readonly FormField[] {
		return this.entries.map((e) => ({
			key: e.definition.key,
			label: e.definition.label,
			required: e.definition.required,
			descriptor: e.descriptor,
			raw: e.raw,
			error: e.error,
		}));
	}

	/** Stores the raw value and clears that field's error. */
	setValue(key: string, raw: FrontmatterValue): void {
		const entry = this.require(key);
		entry.raw = raw;
		entry.error = null;
	}

	/** Coerces and validates every field. On failure the per-field errors are also stored on the fields. */
	submit(): FormSubmitResult {
		const values: Record<string, FrontmatterValue> = {};
		const errors: Record<string, string> = {};
		for (const entry of this.entries) {
			const { definition } = entry;
			const propertyType = this.registry.get(definition.typeId);
			const coerced = propertyType.coerce(entry.raw, definition);
			entry.error = null;
			if (!coerced.ok) {
				entry.error = coerced.reason;
			} else if (definition.required && isEmpty(coerced.value)) {
				entry.error = `${definition.label} is required`;
			} else {
				entry.error = propertyType.validate(coerced.value, definition);
				values[definition.key] = coerced.value;
			}
			if (entry.error !== null) errors[definition.key] = entry.error;
		}
		return Object.keys(errors).length === 0 ? { ok: true, values } : { ok: false, errors };
	}

	private require(key: string): FieldEntry {
		const entry = this.entries.find((e) => e.definition.key === key);
		if (!entry) throw new Error(`Unknown form field "${key}"`);
		return entry;
	}
}

function isEmpty(value: FrontmatterValue): boolean {
	return value === null || value === '' || (Array.isArray(value) && value.length === 0);
}
