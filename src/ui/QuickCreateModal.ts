import { Modal, type App } from 'obsidian';
import type { QuickCreateDialog, QuickCreateResult } from './contracts';
import { QuickCreateState, type QuickCreateDeps } from './state/QuickCreateState';

const INSTRUCTIONS = '↑↓ move · ↵ or tab select · esc dismiss';

/** Single-use input for `<type>:<name>` with a keyboard-driven suggestion list. */
export class QuickCreateModal extends Modal implements QuickCreateDialog {
	private readonly state: QuickCreateState;
	private input: HTMLInputElement | undefined;
	private list: HTMLElement | undefined;
	private result: QuickCreateResult | undefined;
	private used = false;
	private settle: ((value: QuickCreateResult | undefined) => void) | undefined;

	constructor(app: App, deps: QuickCreateDeps) {
		super(app);
		this.state = new QuickCreateState(deps);
	}

	ask(): Promise<QuickCreateResult | undefined> {
		if (this.used) return Promise.reject(new Error('QuickCreateModal is single use'));
		this.used = true;
		this.setTitle('Quick create entity');
		return new Promise((resolve) => {
			this.settle = resolve;
			this.render();
			this.open();
			void this.refresh('');
		});
	}

	private render(): void {
		const { contentEl } = this;
		contentEl.empty();
		const input = contentEl.createEl('input', { type: 'text', cls: 'schema-manager-quick-input' });
		input.placeholder = 'Type:name, for example book:dune';
		input.addEventListener('input', () => void this.refresh(input.value));
		input.addEventListener('keydown', (event: KeyboardEvent) => {
			if (event.key !== 'Enter' || event.isComposing) return;
			event.preventDefault();
			void this.accept();
		});
		this.input = input;
		this.list = contentEl.createDiv({ cls: 'suggestion-container schema-manager-quick-list' });
		contentEl.createDiv({ cls: 'prompt-instructions', text: INSTRUCTIONS });
		this.scope.register([], 'ArrowDown', (event) => this.step(event, 1));
		this.scope.register([], 'ArrowUp', (event) => this.step(event, -1));
		this.scope.register([], 'Tab', (event) => {
			event.preventDefault();
			void this.accept();
			return false;
		});
		window.setTimeout(() => input.focus(), 0);
	}

	private step(event: KeyboardEvent, delta: number): boolean {
		event.preventDefault();
		this.state.move(delta);
		this.draw();
		return false;
	}

	private async refresh(text: string): Promise<void> {
		await this.state.setInput(text);
		this.draw();
	}

	private async accept(): Promise<void> {
		const outcome = this.state.accept();
		if (outcome === undefined) return;
		if (outcome.kind === 'continue') {
			if (this.input) {
				this.input.value = outcome.input;
				this.input.focus();
			}
			await this.refresh(outcome.input);
			return;
		}
		this.result = outcome.result;
		this.close();
	}

	private draw(): void {
		const list = this.list;
		if (!list) return;
		list.empty();
		const items = this.state.items;
		if (items.length === 0) {
			list.createDiv({ cls: 'suggestion-empty', text: 'Type a type, a colon and a name.' });
			return;
		}
		items.forEach((item, index) => {
			const row = list.createDiv({ cls: 'suggestion-item' });
			if (index === this.state.selected) row.addClass('is-selected');
			row.createSpan({ text: item.kind === 'type' ? `${item.label} (type)` : item.label });
		});
		list.querySelector('.is-selected')?.scrollIntoView({ block: 'nearest' });
	}

	onClose(): void {
		super.onClose();
		this.contentEl.empty();
		this.settle?.(this.result);
		this.settle = undefined;
	}
}
