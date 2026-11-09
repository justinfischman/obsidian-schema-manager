import type { App } from 'obsidian';
import type { EntityRef } from '../../domain/EntityRef';
import { createFieldSetting } from './fieldSetting';
import type { FieldKind, FieldRenderContext, FieldRenderer } from './FieldRenderer';
import { buildReferenceOptions } from './ReferenceOptions';
import { ReferenceChipsInput } from './ReferenceChipsInput';
import { ReferenceListState } from '../state/ReferenceListState';

/** Lists the entities of one type, as `EntityRepository.list` does. */
export type EntityLister = (typeId: string) => Promise<readonly EntityRef[]>;

/** Dropdown of the target type's entities, filled asynchronously. */
export class EntityReferenceFieldRenderer implements FieldRenderer {
	readonly kind: FieldKind = 'entityReference';

	constructor(
		private readonly list: EntityLister,
		private readonly app: App,
	) {}

	render(context: FieldRenderContext): void {
		const { field } = context;
		const target = field.descriptor.targetEntityTypeId;
		const current = typeof field.raw === 'string' && field.raw !== '' ? field.raw : null;
		createFieldSetting(context).addDropdown((dropdown) => {
			dropdown.addOption('', '');
			if (current !== null) {
				dropdown.addOption(current, current);
				dropdown.setValue(current);
			}
			dropdown.onChange((value) => context.onChange(value === '' ? null : value));
			if (target === undefined) return;
			void this.list(target)
				.then((refs) => {
					dropdown.selectEl.empty();
					dropdown.addOption('', '');
					for (const option of buildReferenceOptions(refs, current)) dropdown.addOption(option.value, option.label);
					dropdown.setValue(current ?? '');
				})
				.catch(() => undefined);
		});
	}

	/** Chips with a search box; the target type's entities load asynchronously and chosen values stay even if unlisted. */
	renderMultiple(context: FieldRenderContext): void {
		const { field } = context;
		const target = field.descriptor.targetEntityTypeId;
		const state = new ReferenceListState(
			Array.isArray(field.raw) ? field.raw.filter((v): v is string => typeof v === 'string') : [],
		);
		const setting = createFieldSetting(context);
		const input = new ReferenceChipsInput(this.app, setting.controlEl, state, (values) => context.onChange(values));
		if (target === undefined) return;
		void this.list(target)
			.then((refs) => {
				state.setOptions(buildReferenceOptions(refs, null));
				input.draw();
			})
			.catch(() => undefined);
	}
}
