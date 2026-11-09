import { AbstractInputSuggest, setIcon, type App } from 'obsidian';
import type { ReferenceListState } from '../state/ReferenceListState';
import type { ReferenceOption } from './ReferenceOptions';

/** Suggests the unchosen entities under the chips' text input. */
class ReferenceSuggest extends AbstractInputSuggest<ReferenceOption> {
	constructor(
		app: App,
		private readonly input: HTMLInputElement,
		private readonly state: ReferenceListState,
		private readonly onPick: (value: string) => void,
	) {
		super(app, input);
	}

	protected getSuggestions(query: string): ReferenceOption[] {
		return [...this.state.suggestions(query)];
	}

	renderSuggestion(option: ReferenceOption, el: HTMLElement): void {
		el.setText(option.label);
	}

	selectSuggestion(option: ReferenceOption): void {
		this.input.value = '';
		this.onPick(option.value);
		this.close();
	}
}

/** Removable chips for the chosen values with a search box beside them. Thin DOM wiring over `ReferenceListState`. */
export class ReferenceChipsInput {
	private readonly chips: HTMLElement;

	constructor(
		app: App,
		container: HTMLElement,
		private readonly state: ReferenceListState,
		private readonly onChange: (values: string[]) => void,
	) {
		this.chips = container.createDiv({ cls: 'schema-manager-chips' });
		const input = this.chips.createEl('input', { type: 'text', cls: 'schema-manager-chips-input' });
		input.placeholder = 'Search';
		input.addEventListener('keydown', (event) => {
			if (event.key === 'Backspace' && input.value === '' && this.state.removeLast()) this.changed();
		});
		new ReferenceSuggest(app, input, state, (value) => {
			if (this.state.add(value)) this.changed();
		});
		this.draw();
	}

	/** Redraws the chips, for example after the options finished loading. */
	draw(): void {
		for (const chip of Array.from(this.chips.querySelectorAll('.schema-manager-chip'))) chip.remove();
		const input = this.chips.querySelector('.schema-manager-chips-input');
		for (const item of this.state.chosen()) {
			const chip = createDiv({ cls: 'schema-manager-chip' });
			chip.createSpan({ text: item.label });
			const remove = chip.createEl('button', { cls: 'schema-manager-chip-remove', attr: { 'aria-label': `Remove ${item.label}` } });
			setIcon(remove, 'x');
			remove.addEventListener('click', () => {
				if (this.state.remove(item.value)) this.changed();
			});
			this.chips.insertBefore(chip, input);
		}
	}

	private changed(): void {
		this.draw();
		this.onChange(this.state.values());
	}
}
