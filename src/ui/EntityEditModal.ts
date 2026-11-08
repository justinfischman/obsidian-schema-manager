import { ButtonComponent, Modal, type App } from 'obsidian';
import type { EntityType } from '../domain/EntityType';
import type { FrontmatterValue } from '../domain/PropertyDefinition';
import type { PropertyTypeRegistry } from '../domain/properties/PropertyTypeRegistry';
import { ModalKeyboard } from './ModalKeyboard';
import type { EntityEditDialog } from './contracts';
import type { FieldRendererRegistry } from './fields/FieldRendererRegistry';
import { FormState } from './state/FormState';

/** Form generated from the entity type's schema. Use once per `edit` call. */
export class EntityEditModal extends Modal implements EntityEditDialog {
	private form: FormState | undefined;
	private heading = '';
	private result: Record<string, FrontmatterValue> | undefined;
	private settle: ((values: Record<string, FrontmatterValue> | undefined) => void) | undefined;

	constructor(
		app: App,
		private readonly registry: PropertyTypeRegistry,
		private readonly renderers: FieldRendererRegistry,
	) {
		super(app);
	}

	edit(type: EntityType, initial?: Readonly<Record<string, unknown>>): Promise<Record<string, FrontmatterValue> | undefined> {
		this.form = new FormState(type, this.registry, initial);
		this.heading = `Edit ${type.name}`;
		return new Promise((resolve) => {
			this.settle = resolve;
			this.open();
		});
	}

	onOpen(): void {
		const form = this.form;
		if (form) new ModalKeyboard(this.contentEl).onSubmit('plain', () => this.submit(form));
		this.render();
	}

	onClose(): void {
		this.contentEl.empty();
		this.settle?.(this.result);
	}

	private render(): void {
		const form = this.form;
		if (!form) return;
		const { contentEl } = this;
		contentEl.empty();
		contentEl.createEl('h3', { text: this.heading });
		const body = contentEl.createDiv();
		for (const field of form.fields()) {
			this.renderers.render({ field, container: body, onChange: (raw) => form.setValue(field.key, raw) });
		}
		const footer = contentEl.createDiv({ cls: 'modal-button-container' });
		new ButtonComponent(footer).setButtonText('Save').setCta().onClick(() => this.submit(form));
		new ButtonComponent(footer).setButtonText('Cancel').onClick(() => this.close());
		new ModalKeyboard(contentEl).hint('Press Enter in a field to save, Tab to move between fields, Esc to cancel.');
		contentEl.querySelector<HTMLElement>('input, textarea, select')?.focus();
	}

	private submit(form: FormState): void {
		const outcome = form.submit();
		if (outcome.ok) {
			this.result = outcome.values;
			this.close();
			return;
		}
		this.render();
	}
}
