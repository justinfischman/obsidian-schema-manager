import { SuggestModal, type App } from 'obsidian';
import type { ChoiceDialog, ChoiceItem } from './contracts';

/** Pick-one list with fuzzy-free substring filtering. */
export class ChoiceModal extends SuggestModal<ChoiceItem> implements ChoiceDialog {
	private items: readonly ChoiceItem[] = [];
	private chosen: string | undefined;
	private settle: ((id: string | undefined) => void) | undefined;

	constructor(app: App) {
		super(app);
	}

	choose(items: readonly ChoiceItem[], placeholder?: string): Promise<string | undefined> {
		this.items = items;
		this.setInstructions([
			{ command: '↑↓', purpose: 'to navigate' },
			{ command: '↵', purpose: 'to choose' },
			{ command: 'esc', purpose: 'to cancel' },
		]);
		if (placeholder !== undefined) this.setPlaceholder(placeholder);
		return new Promise((resolve) => {
			this.settle = resolve;
			this.open();
		});
	}

	getSuggestions(query: string): ChoiceItem[] {
		const needle = query.trim().toLowerCase();
		return this.items.filter((item) => item.label.toLowerCase().includes(needle));
	}

	renderSuggestion(item: ChoiceItem, el: HTMLElement): void {
		el.setText(item.label);
	}

	onChooseSuggestion(item: ChoiceItem): void {
		this.chosen = item.id;
	}

	onClose(): void {
		super.onClose();
		// The chosen item is reported right after close, so settle on the next tick.
		window.setTimeout(() => this.settle?.(this.chosen), 0);
	}
}
