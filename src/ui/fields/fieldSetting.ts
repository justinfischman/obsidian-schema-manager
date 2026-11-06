import { Setting } from 'obsidian';
import type { FieldRenderContext } from './FieldRenderer';

/** Creates the labelled row every renderer fills; the validation error shows as its description. */
export function createFieldSetting(context: FieldRenderContext): Setting {
	const { field, container } = context;
	const setting = new Setting(container).setName(field.required ? `${field.label} (required)` : field.label);
	if (field.error !== null) {
		setting.setDesc(field.error);
		setting.descEl.addClass('schema-manager-field-error');
	}
	return setting;
}

/** The current raw value as text for an input. */
export function rawToText(raw: unknown): string {
	if (raw === null || raw === undefined) return '';
	if (typeof raw === 'string') return raw;
	if (typeof raw === 'number' || typeof raw === 'boolean') return String(raw);
	return '';
}
