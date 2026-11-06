import type { FrontmatterValue, PropertyDefinition } from '../PropertyDefinition';

export type CoerceResult =
	| { readonly ok: true; readonly value: FrontmatterValue }
	| { readonly ok: false; readonly reason: string };

/** UI-free description of the form field a property needs. */
export interface FieldDescriptor {
	readonly kind:
		| 'text'
		| 'textarea'
		| 'number'
		| 'toggle'
		| 'date'
		| 'datetime'
		| 'select'
		| 'multiSelect'
		| 'url'
		| 'entityReference';
	readonly choices?: readonly string[];
	readonly targetEntityTypeId?: string;
}

export interface BaseColumn {
	readonly key: string;
	readonly displayName: string;
}

/** Contract every property kind honours; callers never branch on the concrete type. */
export interface PropertyType {
	readonly id: string;
	readonly label: string;
	/** Returns an error message, or null when the value is acceptable. */
	validate(value: unknown, definition: PropertyDefinition): string | null;
	/** Converts an arbitrary stored value; empty values become null. */
	coerce(value: unknown, definition: PropertyDefinition): CoerceResult;
	defaultValue(definition: PropertyDefinition): FrontmatterValue;
	toBaseColumn(definition: PropertyDefinition): BaseColumn;
	fieldDescriptor(definition: PropertyDefinition): FieldDescriptor;
}
