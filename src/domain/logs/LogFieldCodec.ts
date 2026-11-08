import type { FrontmatterValue, PropertyDefinition } from '../PropertyDefinition';
import type { PropertyTypeRegistry } from '../properties/PropertyTypeRegistry';
import type { ParsedField } from './LogLineParser';
import { collapseNewlines, escapeItem, escapeText } from './LogValues';

export type FieldCoercion =
	| { readonly ok: true; readonly value: FrontmatterValue }
	| { readonly ok: false; readonly reason: string };

export type FieldEncoding =
	| { readonly ok: true; readonly text: string | null }
	| { readonly ok: false; readonly reason: string };

const MULTI_SELECT_TYPE_ID = 'multiSelect';
const ENTITY_REFERENCE_TYPE_ID = 'entityReference';

/**
 * Turns one field's value into line text and back. A field is list-valued when its type is
 * multi-select or its options say `multiple`; list items are coerced one by one by the property type.
 */
export class LogFieldCodec {
	constructor(
		readonly definition: PropertyDefinition,
		private readonly registry: PropertyTypeRegistry,
	) {}

	get isList(): boolean {
		return this.definition.typeId === MULTI_SELECT_TYPE_ID || this.definition.options.multiple === true;
	}

	/** True for null, blank text and an empty list; `false` and `0` are values. */
	isEmpty(value: FrontmatterValue): boolean {
		return value === null || value === '' || (Array.isArray(value) && value.length === 0);
	}

	/** The value a parsed field hands to `coerce`: the list items, or the single text. */
	decode(field: ParsedField): FrontmatterValue {
		return this.isList ? [...field.items] : field.text;
	}

	/**
	 * Coerces a supplied value with the property type after collapsing line breaks and trimming text.
	 * Absent input is not passed to the type (so an unset checkbox stays unset): null, or an empty list.
	 */
	coerce(input: FrontmatterValue | undefined): FieldCoercion {
		if (!this.registry.has(this.definition.typeId)) {
			return { ok: false, reason: `Unknown property type "${this.definition.typeId}"` };
		}
		const type = this.registry.get(this.definition.typeId);
		if (!this.isList) {
			if (Array.isArray(input)) return { ok: false, reason: `${this.definition.label} takes a single value` };
			if (input === undefined || input === null) return { ok: true, value: null };
			const result = type.coerce(cleaned(input), this.definition);
			return result.ok ? { ok: true, value: result.value } : { ok: false, reason: result.reason };
		}
		const items = Array.isArray(input) ? (input as readonly FrontmatterValue[]) : input === undefined ? [] : [input];
		if (this.definition.typeId === MULTI_SELECT_TYPE_ID) {
			const result = type.coerce(items.map(cleaned), this.definition);
			return result.ok ? { ok: true, value: result.value } : { ok: false, reason: result.reason };
		}
		const coerced: FrontmatterValue[] = [];
		for (const item of items) {
			const result = type.coerce(cleaned(item), this.definition);
			if (!result.ok) return { ok: false, reason: result.reason };
			if (!this.isEmpty(result.value)) coerced.push(result.value);
		}
		return { ok: true, value: coerced };
	}

	/** Renders a coerced value as the text between `:: ` and `]`; null text means the field is omitted. */
	encode(value: FrontmatterValue): FieldEncoding {
		if (!Array.isArray(value)) return this.encodeOne(value, false);
		const parts: string[] = [];
		for (const item of value as readonly FrontmatterValue[]) {
			const part = this.encodeOne(item, true);
			if (!part.ok) return part;
			if (part.text !== null) parts.push(part.text);
		}
		return { ok: true, text: parts.length === 0 ? null : parts.join(', ') };
	}

	private encodeOne(value: FrontmatterValue, inList: boolean): FieldEncoding {
		if (value === null) return { ok: true, text: null };
		if (value === false) return { ok: true, text: null };
		if (typeof value === 'boolean' || typeof value === 'number') return { ok: true, text: String(value) };
		if (typeof value !== 'string') return { ok: false, reason: 'Nested lists cannot be written' };
		const text = collapseNewlines(value).trim();
		if (text === '') return { ok: true, text: null };
		if (this.definition.typeId === ENTITY_REFERENCE_TYPE_ID) {
			return text.includes('\\')
				? { ok: false, reason: `Link "${text}" contains a backslash and cannot be written` }
				: { ok: true, text };
		}
		return { ok: true, text: inList ? escapeItem(text) : escapeText(text) };
	}
}

function cleaned(value: FrontmatterValue | undefined): FrontmatterValue | undefined {
	return typeof value === 'string' ? collapseNewlines(value).trim() : value;
}
