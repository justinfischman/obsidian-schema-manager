import { ButtonComponent, Modal, Setting, type App } from 'obsidian';
import type { PropertyDefinition } from '../domain/PropertyDefinition';
import type { PropertyTypeRegistry } from '../domain/properties/PropertyTypeRegistry';
import type { LogType } from '../domain/logs/LogType';
import type { LogTypeEditorDialog } from './contracts';
import { supportsMultipleValues } from './fields/listKinds';
import { ModalKeyboard } from './ModalKeyboard';
import type { SchemaEditorTarget } from './SchemaEditorModal';
import type { LogTypeDraft } from './state/LogTypeDraft';

export const LOG_TYPE_WARNINGS: readonly string[] = [
	'Editing a log type affects new lines only. Lines already written are not changed.',
	'There is no migration and no backup.',
	'Whether the type is a task is fixed after the type is created.',
];

/** Edits a log type's name, options and fields. Saving stays with the caller. Use once per `edit` call. */
export class LogTypeEditorModal extends Modal implements LogTypeEditorDialog {
	private draft: LogTypeDraft | undefined;
	private errors: readonly string[] = [];
	private focusNewField = false;
	private result: LogType | undefined;
	private settle: ((type: LogType | undefined) => void) | undefined;

	/** `targets` are the entity types a link field may point to. */
	constructor(
		app: App,
		private readonly registry: PropertyTypeRegistry,
		private readonly targets: readonly SchemaEditorTarget[],
	) {
		super(app);
	}

	edit(draft: LogTypeDraft): Promise<LogType | undefined> {
		this.draft = draft;
		return new Promise((resolve) => {
			this.settle = resolve;
			this.open();
		});
	}

	onOpen(): void {
		const draft = this.draft;
		if (draft) new ModalKeyboard(this.contentEl).onSubmit('mod', () => this.save(draft));
		this.render();
	}

	onClose(): void {
		this.contentEl.empty();
		this.settle?.(this.result);
	}

	private render(): void {
		const draft = this.draft;
		if (!draft) return;
		const { contentEl } = this;
		contentEl.empty();
		contentEl.createEl('h3', { text: draft.isNew ? 'Add log type' : `Edit ${draft.name}` });
		const warnings = contentEl.createDiv({ cls: 'mod-warning' });
		for (const warning of LOG_TYPE_WARNINGS) warnings.createDiv({ text: warning });
		for (const message of this.errors) contentEl.createDiv({ cls: 'schema-manager-field-error', text: message });

		this.renderIdentity(contentEl, draft);
		this.renderOptions(contentEl, draft);
		contentEl.createEl('h4', { text: 'Fields' });
		for (const field of draft.fields.properties()) this.renderField(contentEl, draft, field);

		const footer = contentEl.createDiv({ cls: 'modal-button-container' });
		new ButtonComponent(footer).setButtonText('Add field').onClick(() => {
			const typeId = this.registry.list()[0]?.id;
			if (typeId === undefined) return;
			draft.fields.add({ key: '', label: '', typeId });
			this.focusNewField = true;
			this.render();
		});
		new ButtonComponent(footer).setButtonText('Save').setCta().onClick(() => this.save(draft));
		new ButtonComponent(footer).setButtonText('Cancel').onClick(() => this.close());
		new ModalKeyboard(contentEl).hint('Press Tab to move between fields, Ctrl+Enter or Cmd+Enter to save, Esc to cancel.');
		this.placeFocus();
	}

	private placeFocus(): void {
		const boxes = Array.from(this.contentEl.querySelectorAll<HTMLElement>('.schema-manager-schema-property'));
		const target = this.focusNewField
			? boxes[boxes.length - 1]?.querySelector<HTMLElement>('input')
			: this.contentEl.querySelector<HTMLElement>('input');
		this.focusNewField = false;
		target?.focus();
	}

	private renderIdentity(parent: HTMLElement, draft: LogTypeDraft): void {
		new Setting(parent).setName('Name').addText((text) => text.setValue(draft.name).onChange((value) => draft.setName(value)));
		new Setting(parent)
			.setName('ID')
			.setDesc(
				draft.canEditId
					? 'Written in every line as logType. Lowercase letters, digits, "-" or "_". Cannot be changed later.'
					: 'Written in every line as logType. Fixed after creation.',
			)
			.addText((text) => text.setValue(draft.id).setDisabled(!draft.canEditId).onChange((value) => draft.setId(value)));
	}

	private renderOptions(parent: HTMLElement, draft: LogTypeDraft): void {
		new Setting(parent)
			.setName('Task lines')
			.setDesc(draft.canEditIsTask ? 'Start each line with a checkbox. Cannot be changed later.' : 'Fixed after creation.')
			.addToggle((toggle) => toggle.setValue(draft.isTask).setDisabled(!draft.canEditIsTask).onChange((value) => draft.setIsTask(value)));
		new Setting(parent)
			.setName('Add tag')
			.setDesc('End each new line with a tag named after the ID.')
			.addToggle((toggle) => toggle.setValue(draft.addTag).onChange((value) => draft.setAddTag(value)));
		new Setting(parent)
			.setName('Date field')
			.setDesc('A date field that sets the line date. Otherwise the note date or today is used.')
			.addDropdown((dropdown) => {
				dropdown.addOption('', 'None');
				for (const field of draft.dateFieldChoices()) dropdown.addOption(field.key, field.label === '' ? field.key : field.label);
				dropdown.setValue(draft.dateKey ?? '').onChange((value) => draft.setDateKey(value));
			});
	}

	private renderField(parent: HTMLElement, draft: LogTypeDraft, field: PropertyDefinition): void {
		const box = parent.createDiv({ cls: 'schema-manager-schema-property' });
		const fields = draft.fields;
		new Setting(box)
			.setName('Key')
			.addText((t) => t.setValue(field.key).onChange((v) => fields.rename(field.id, v.trim())))
			.addText((t) => t.setPlaceholder('Label').setValue(field.label).onChange((v) => fields.setLabel(field.id, v)));
		new Setting(box)
			.setName('Type')
			.addDropdown((d) => {
				for (const pt of this.registry.list()) d.addOption(pt.id, pt.label);
				d.setValue(field.typeId).onChange((v) => {
					fields.retype(field.id, v);
					this.render();
				});
			});
		new Setting(box)
			.setName('Required')
			.setDesc('A line cannot be added without a value.')
			.addToggle((t) => t.setValue(field.required).onChange((v) => fields.setRequired(field.id, v)));
		this.renderFieldOptions(box, draft, field);
		if (supportsMultipleValues(this.registry.get(field.typeId).fieldDescriptor(field).kind)) {
			new Setting(box)
				.setName('Allow several values')
				.setDesc('Store a list instead of one value.')
				.addToggle((t) => t.setValue(field.options.multiple === true).onChange((v) => fields.setMultiple(field.id, v)));
		}
		new Setting(box)
			.addButton((b) =>
				b.setIcon('arrow-up').setTooltip('Move up').onClick(() => {
					fields.moveUp(field.id);
					this.render();
				}),
			)
			.addButton((b) =>
				b.setIcon('arrow-down').setTooltip('Move down').onClick(() => {
					fields.moveDown(field.id);
					this.render();
				}),
			)
			.addButton((b) =>
				b.setIcon('trash').setTooltip('Remove field').setWarning().onClick(() => {
					fields.remove(field.id);
					if (draft.dateKey === field.key) draft.setDateKey(undefined);
					this.render();
				}),
			);
	}

	private renderFieldOptions(box: HTMLElement, draft: LogTypeDraft, field: PropertyDefinition): void {
		const kind = this.registry.get(field.typeId).fieldDescriptor(field).kind;
		if (kind === 'select' || kind === 'multiSelect') {
			new Setting(box)
				.setName('Choices')
				.setDesc('Separate choices with commas.')
				.addText((t) =>
					t.setValue((field.options.choices ?? []).join(', ')).onChange((v) => {
						const choices = v.split(',').map((c) => c.trim()).filter((c) => c !== '');
						draft.fields.setOptions(field.id, { ...field.options, choices });
					}),
				);
		} else if (kind === 'entityReference') {
			new Setting(box).setName('Points to').addDropdown((d) => {
				d.addOption('', '');
				for (const target of this.targets) d.addOption(target.id, target.name);
				d.setValue(field.options.targetEntityTypeId ?? '').onChange((v) => {
					draft.fields.setOptions(field.id, { ...field.options, targetEntityTypeId: v === '' ? undefined : v });
				});
			});
		}
	}

	private save(draft: LogTypeDraft): void {
		const outcome = draft.validate();
		if (!outcome.ok) {
			this.errors = outcome.errors;
			this.render();
			return;
		}
		this.result = outcome.type;
		this.close();
	}
}
