import { createFieldSetting, rawToText } from './fieldSetting';
import type { FieldKind, FieldRenderContext, FieldRenderer } from './FieldRenderer';

type InputType = 'text' | 'number' | 'url' | 'date' | 'datetime-local';

/** Single-line input for text, url, number, date and datetime fields. */
export class TextInputFieldRenderer implements FieldRenderer {
	constructor(
		readonly kind: FieldKind,
		private readonly inputType: InputType,
	) {}

	render(context: FieldRenderContext): void {
		const setting = createFieldSetting(context);
		setting.addText((text) => {
			text.inputEl.type = this.inputType;
			text.setValue(rawToText(context.field.raw));
			text.onChange((value) => context.onChange(value));
		});
	}
}

/** Multi-line input for textarea fields. */
export class TextAreaFieldRenderer implements FieldRenderer {
	readonly kind: FieldKind = 'textarea';

	render(context: FieldRenderContext): void {
		const setting = createFieldSetting(context);
		setting.addTextArea((area) => {
			area.setValue(rawToText(context.field.raw));
			area.onChange((value) => context.onChange(value));
		});
	}
}
