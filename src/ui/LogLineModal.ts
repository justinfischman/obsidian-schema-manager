import { ButtonComponent, Modal, Setting, type App } from 'obsidian';
import type { PropertyTypeRegistry } from '../domain/properties/PropertyTypeRegistry';
import type { LogType } from '../domain/logs/LogType';
import { ModalKeyboard } from './ModalKeyboard';
import type { LogLineDialog } from './contracts';
import type { FieldRendererRegistry } from './fields/FieldRendererRegistry';
import { LogLineFormState, type LogLineFormContext } from './state/LogLineFormState';

/** Form for one log line: description first, then the type's fields. Use once per `compose` call. */
export class LogLineModal extends Modal implements LogLineDialog {
	private form: LogLineFormState | undefined;
	private heading = '';
	private result: string | undefined;
	private settle: ((line: string | undefined) => void) | undefined;

	constructor(
		app: App,
		private readonly registry: PropertyTypeRegistry,
		private readonly renderers: FieldRendererRegistry,
	) {
		super(app);
	}

	compose(type: LogType, context: LogLineFormContext): Promise<string | undefined> {
		this.form = new LogLineFormState(type, this.registry, context);
		this.heading = `Insert ${type.name.toLowerCase()} log line`;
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
		this.renderHead(form, body);
		for (const field of form.fields()) {
			this.renderers.render({ field, container: body, onChange: (raw) => form.setValue(field.key, raw) });
		}
		for (const message of form.headErrors()) {
			body.createDiv({ cls: 'schema-manager-field-error', text: message });
		}
		const footer = contentEl.createDiv({ cls: 'modal-button-container' });
		new ButtonComponent(footer).setButtonText('Insert').setCta().onClick(() => this.submit(form));
		new ButtonComponent(footer).setButtonText('Cancel').onClick(() => this.close());
		new ModalKeyboard(contentEl).hint('Press Enter in a field to insert, Tab to move between fields, Esc to cancel.');
		contentEl.querySelector<HTMLElement>('input, textarea, select')?.focus();
	}

	private renderHead(form: LogLineFormState, container: HTMLElement): void {
		const head = form.head();
		new Setting(container).setName(`${head.descriptionLabel} (required)`).addText((text) => {
			text.setValue(head.description);
			text.onChange((value) => form.setDescription(value));
		});
		if (head.date !== undefined) {
			new Setting(container).setName('Date').setDesc('Optional. Leave empty to write no date.').addText((text) => {
				text.inputEl.type = 'date';
				text.setValue(head.date ?? '');
				text.onChange((value) => form.setDate(value));
			});
		}
		if (head.checked !== undefined) {
			new Setting(container).setName('Done').addToggle((toggle) => {
				toggle.setValue(head.checked === true);
				toggle.onChange((value) => form.setChecked(value));
			});
		}
	}

	private submit(form: LogLineFormState): void {
		const outcome = form.submit();
		if (outcome.ok) {
			this.result = outcome.line;
			this.close();
			return;
		}
		this.render();
	}
}
