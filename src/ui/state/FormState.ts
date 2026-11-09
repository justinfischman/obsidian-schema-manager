import type { EntityType } from '../../domain/EntityType';
import type { FrontmatterValue, PropertyDefinition } from '../../domain/PropertyDefinition';
import type { FieldDescriptor } from '../../domain/properties/PropertyType';
import type { CoerceResult, PropertyType } from '../../domain/properties/PropertyType';
import type { PropertyTypeRegistry } from '../../domain/properties/PropertyTypeRegistry';
import { supportsMultipleValues } from '../fields/listKinds';

/** One form field as the view renders it. */
export interface FormField {
	readonly key: string;
	readonly label: string;
	readonly required: boolean;
	readonly descriptor: FieldDescriptor;
	/** True when the field takes a list of values (`options.multiple`) and the view should draw a list input. */
	readonly multiple: boolean;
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
			multiple: isMultiple(e),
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
			const multiple = isMultiple(entry);
			const coerced = multiple
				? coerceItems(propertyType, entry.raw, definition)
				: propertyType.coerce(entry.raw, definition);
			entry.error = null;
			if (!coerced.ok) {
				entry.error = coerced.reason;
			} else if (definition.required && isEmpty(coerced.value)) {
				entry.error = `${definition.label} is required`;
			} else {
				entry.error = multiple
					? validateItems(propertyType, coerced.value, definition)
					: propertyType.validate(coerced.value, definition);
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

function isMultiple(entry: FieldEntry): boolean {
	return entry.definition.options.multiple === true && supportsMultipleValues(entry.descriptor.kind);
}

/** Coerces each item of a list-valued field with the property type; empty items are dropped. */
function coerceItems(type: PropertyType, raw: FrontmatterValue, definition: PropertyDefinition): CoerceResult {
	const items = Array.isArray(raw) ? (raw as readonly FrontmatterValue[]) : raw === null || raw === '' ? [] : [raw];
	const values: FrontmatterValue[] = [];
	for (const item of items) {
		const result = type.coerce(item, definition);
		if (!result.ok) return result;
		if (!isEmpty(result.value)) values.push(result.value);
	}
	return { ok: true, value: values };
}

function validateItems(type: PropertyType, value: FrontmatterValue, definition: PropertyDefinition): string | null {
	for (const item of Array.isArray(value) ? (value as readonly FrontmatterValue[]) : [value]) {
		const error = type.validate(item, definition);
		if (error !== null) return error;
	}
	return null;
}
