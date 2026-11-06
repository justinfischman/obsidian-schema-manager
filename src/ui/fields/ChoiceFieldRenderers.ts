import type { FrontmatterValue } from '../../domain/PropertyDefinition';
import { createFieldSetting, rawToText } from './fieldSetting';
import type { FieldKind, FieldRenderContext, FieldRenderer } from './FieldRenderer';

export class ToggleFieldRenderer implements FieldRenderer {
	readonly kind: FieldKind = 'toggle';

	render(context: FieldRenderContext): void {
		createFieldSetting(context).addToggle((toggle) => {
			toggle.setValue(context.field.raw === true);
			toggle.onChange((value) => context.onChange(value));
		});
	}
}

export class SelectFieldRenderer implements FieldRenderer {
	readonly kind: FieldKind = 'select';

	render(context: FieldRenderContext): void {
		const choices = context.field.descriptor.choices ?? [];
		createFieldSetting(context).addDropdown((dropdown) => {
			dropdown.addOption('', '');
			for (const choice of choices) dropdown.addOption(choice, choice);
			dropdown.setValue(rawToText(context.field.raw));
			dropdown.onChange((value) => context.onChange(value === '' ? null : value));
		});
	}
}

/** One checkbox per choice, drawn under the label. */
export class MultiSelectFieldRenderer implements FieldRenderer {
	readonly kind: FieldKind = 'multiSelect';

	render(context: FieldRenderContext): void {
		const choices = context.field.descriptor.choices ?? [];
		const raw = context.field.raw;
		const chosen = new Set<string>(Array.isArray(raw) ? raw.filter((v): v is string => typeof v === 'string') : []);
		const setting = createFieldSetting(context);
		const list = setting.controlEl.createDiv({ cls: 'schema-manager-multiselect' });
		for (const choice of choices) {
			const label = list.createEl('label', { cls: 'schema-manager-multiselect-item' });
			const box = label.createEl('input', { type: 'checkbox' });
			box.checked = chosen.has(choice);
			label.createSpan({ text: choice });
			box.addEventListener('change', () => {
				if (box.checked) chosen.add(choice);
				else chosen.delete(choice);
				const next: FrontmatterValue = choices.filter((c) => chosen.has(c));
				context.onChange(next);
			});
		}
	}
}
