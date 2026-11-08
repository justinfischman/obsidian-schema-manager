import { Modal, Setting, type App } from 'obsidian';
import { ModalKeyboard } from './ModalKeyboard';
import type { PromptDialog, PromptOptions } from './contracts';

/** Single-use text prompt with Create and Cancel buttons; Enter confirms. */
export class PromptModal extends Modal implements PromptDialog {
	private value = '';
	private result: string | undefined;
	private used = false;
	private settle: ((value: string | undefined) => void) | undefined;

	constructor(app: App) {
		super(app);
	}

	prompt(title: string, options: PromptOptions = {}): Promise<string | undefined> {
		if (this.used) return Promise.reject(new Error('PromptModal is single use'));
		this.used = true;
		this.value = options.initial ?? '';
		this.setTitle(title);
		return new Promise((resolve) => {
			this.settle = resolve;
			this.render(options);
			this.open();
		});
	}

	private render(options: PromptOptions): void {
		const { contentEl } = this;
		contentEl.empty();
		new Setting(contentEl).addText((text) => {
			text.setValue(this.value);
			if (options.placeholder !== undefined) text.setPlaceholder(options.placeholder);
			text.onChange((v) => {
				this.value = v;
			});
			text.inputEl.addEventListener('keydown', (event: KeyboardEvent) => {
				if (event.key !== 'Enter' || event.isComposing) return;
				event.preventDefault();
				this.submit();
			});
			window.setTimeout(() => text.inputEl.focus(), 0);
		});
		new Setting(contentEl)
			.addButton((b) => b.setButtonText('Create').setCta().onClick(() => this.submit()))
			.addButton((b) => b.setButtonText('Cancel').onClick(() => this.close()));
		new ModalKeyboard(contentEl).hint('Press Enter to confirm, Esc to cancel.');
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
