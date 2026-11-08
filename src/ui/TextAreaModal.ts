import { Modal, Setting, type App } from 'obsidian';
import { ModalKeyboard } from './ModalKeyboard';
import type { TextAreaDialog, TextAreaOptions } from './contracts';

/** Single-use multi-line text prompt with a submit and a Cancel button. */
export class TextAreaModal extends Modal implements TextAreaDialog {
	private value = '';
	private result: string | undefined;
	private used = false;
	private settle: ((value: string | undefined) => void) | undefined;

	constructor(app: App) {
		super(app);
	}

	prompt(title: string, options: TextAreaOptions = {}): Promise<string | undefined> {
		if (this.used) return Promise.reject(new Error('TextAreaModal is single use'));
		this.used = true;
		this.setTitle(title);
		return new Promise((resolve) => {
			this.settle = resolve;
			this.render(options);
			this.open();
		});
	}

	private render(options: TextAreaOptions): void {
		const { contentEl } = this;
		contentEl.empty();
		if (options.description !== undefined) contentEl.createEl('p', { text: options.description });
		new Setting(contentEl).addTextArea((area) => {
			if (options.placeholder !== undefined) area.setPlaceholder(options.placeholder);
			area.inputEl.rows = 12;
			area.inputEl.addClass('schema-manager-textarea');
			area.onChange((v) => {
				this.value = v;
			});
			window.setTimeout(() => area.inputEl.focus(), 0);
		});
		new Setting(contentEl)
			.addButton((b) => b.setButtonText(options.submitLabel ?? 'OK').setCta().onClick(() => this.submit()))
			.addButton((b) => b.setButtonText('Cancel').onClick(() => this.close()));
		const keys = new ModalKeyboard(contentEl);
		keys.onSubmit('mod', () => this.submit());
		keys.hint('Press Ctrl+Enter or Cmd+Enter to submit, Tab to reach the buttons, Esc to cancel.');
	}

	private submit(): void {
		this.result = this.value;
		this.close();
	}

	onClose(): void {
		super.onClose();
		this.contentEl.empty();
		this.settle?.(this.result);
		this.settle = undefined;
	}
}
