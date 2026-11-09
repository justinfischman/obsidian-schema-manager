import type { FrontmatterValue } from '../../domain/PropertyDefinition';
import type { FieldDescriptor } from '../../domain/properties/PropertyType';
import type { FormField } from '../state/FormState';

export type FieldKind = FieldDescriptor['kind'];

/** Everything a renderer needs to draw one form field. */
export interface FieldRenderContext {
	readonly field: FormField;
	readonly container: HTMLElement;
	/** Reports the raw value the user entered; the form state coerces it on submit. */
	readonly onChange: (raw: FrontmatterValue) => void;
}

/** Draws one kind of form field. */
export interface FieldRenderer {
	readonly kind: FieldKind;
	render(context: FieldRenderContext): void;
	/** Draws the field as a list input; used when the field allows several values. Absent: the registry's list fallback is used. */
	renderMultiple?(context: FieldRenderContext): void;
}
