import type { App } from 'obsidian';
import { MultiSelectFieldRenderer, SelectFieldRenderer, ToggleFieldRenderer } from './ChoiceFieldRenderers';
import { EntityReferenceFieldRenderer, type EntityLister } from './EntityReferenceFieldRenderer';
import { FieldRendererRegistry } from './FieldRendererRegistry';
import { CommaListFieldRenderer } from './CommaListFieldRenderer';
import { TextAreaFieldRenderer, TextInputFieldRenderer } from './TextInputFieldRenderer';

/** Registry holding a renderer for every field kind. */
export function createFieldRenderers(list: EntityLister, app: App): FieldRendererRegistry {
	return new FieldRendererRegistry(
		[
			new TextInputFieldRenderer('text', 'text'),
			new TextAreaFieldRenderer(),
			new TextInputFieldRenderer('number', 'number'),
			new ToggleFieldRenderer(),
			new TextInputFieldRenderer('date', 'date'),
			new TextInputFieldRenderer('datetime', 'datetime-local'),
			new SelectFieldRenderer(),
			new MultiSelectFieldRenderer(),
			new TextInputFieldRenderer('url', 'url'),
			new EntityReferenceFieldRenderer(list, app),
		],
		new CommaListFieldRenderer(),
	);
}
