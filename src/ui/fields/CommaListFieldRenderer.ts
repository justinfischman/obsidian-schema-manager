import { createFieldSetting } from './fieldSetting';
import type { FieldKind, FieldRenderContext, FieldRenderer } from './FieldRenderer';
import { splitListInput } from './listKinds';

/** One text box for a field that allows several values; the items are comma-separated. */
export class CommaListFieldRenderer implements FieldRenderer {
	readonly kind: FieldKind = 'text';

	render(context: FieldRenderContext): void {
		const raw = context.field.raw;
		const current = Array.isArray(raw)
			? raw.filter((item): item is string | number => typeof item === 'string' || typeof item === 'number').join(', ')
			: typeof raw === 'string' || typeof raw === 'number'
				? String(raw)
				: '';
		createFieldSetting(context).addText((text) => {
			text.setPlaceholder('Separate values with commas');
			text.setValue(current);
			text.onChange((value) => context.onChange(splitListInput(value)));
		});
	}
}
