import { ButtonComponent, Modal, type App } from 'obsidian';
import type { EntityRef } from '../domain/EntityRef';
import type { EntityPickerDialog, EntityPickerOptions, PickerResult } from './contracts';
import { ModalKeyboard } from './ModalKeyboard';
import { PickerState, type PickerRow } from './state/PickerState';

export interface EntityPickerDeps {
	readonly find: (typeId: string, query: string) => Promise<readonly EntityRef[]>;
	readonly recents?: (typeId: string) => readonly string[];
}

/** Two-step picker: choose a type, then search and choose entities. Use once per `pick` call. */
export class EntityPickerModal extends Modal implements EntityPickerDialog {
	private state: PickerState | undefined;
	private result: PickerResult | undefined;
	private settle: ((result: PickerResult | undefined) => void) | undefined;
	private title = 'Choose an entity';
	private multiple = false;

	constructor(
		app: App,
		private readonly deps: EntityPickerDeps,
	) {
		super(app);
	}

	pick(options: EntityPickerOptions): Promise<PickerResult | undefined> {
		this.multiple = options.multiple;
		this.title = options.title ?? 'Choose an entity';
		this.state = new PickerState({ ...options, find: this.deps.find, recents: this.deps.recents });
		return new Promise((resolve) => {
			this.settle = resolve;
			this.open();
		});
	}

	onOpen(): void {
		const state = this.state;
		if (!state) return;
		if (state.step === 'entity') void state.refresh().then(() => this.renderEntityStep(state));
		else this.renderTypeStep(state);
	}

	onClose(): void {
		this.contentEl.empty();
		this.settle?.(this.result);
	}

	private renderTypeStep(state: PickerState): void {
		const { contentEl } = this;
		contentEl.empty();
		contentEl.createEl('h3', { text: this.title });
		const list = contentEl.createDiv({ cls: 'schema-manager-picker-list' });
		for (const type of state.types) {
			const row = list.createDiv({ cls: 'schema-manager-picker-row', text: type.name });
			row.tabIndex = 0;
			const choose = (): void => {
				void state.chooseType(type.id).then(() => this.renderEntityStep(state));
			};
			row.addEventListener('click', choose);
			row.addEventListener('keydown', (e) => {
				if (e.key === 'Enter' || e.key === ' ') {
					e.preventDefault();
					choose();
				}
			});
		}
		const keys = new ModalKeyboard(contentEl);
		keys.navigateRows(list);
		keys.hint('Use the arrow keys to move, Enter to choose, Esc to cancel.');
		list.querySelector<HTMLElement>('.schema-manager-picker-row')?.focus();
	}

	private renderEntityStep(state: PickerState): void {
		const { contentEl } = this;
		contentEl.empty();
		contentEl.createEl('h3', { text: this.title });
		const search = contentEl.createEl('input', { type: 'text', placeholder: 'Search by name', cls: 'schema-manager-picker-search' });
		search.value = state.query;
		const list = contentEl.createDiv({ cls: 'schema-manager-picker-list' });
		const keys = new ModalKeyboard(contentEl);
		keys.navigateRows(list, search);
		keys.hint(
			this.multiple
				? 'Keep typing to search. Arrow keys move, Enter or Space toggles, Ctrl+Enter or Cmd+Enter confirms, Esc cancels.'
				: 'Keep typing to search. Arrow keys move, Enter chooses, Esc cancels.',
		);
		const footer = contentEl.createDiv({ cls: 'modal-button-container' });
		const confirm = new ButtonComponent(footer).setButtonText('Confirm').setCta().onClick(() => this.finish(state));
		if (state.canGoBack) {
			new ButtonComponent(footer).setButtonText('Back').onClick(() => {
				if (state.back()) this.renderTypeStep(state);
			});
		}
		new ButtonComponent(footer).setButtonText('Cancel').onClick(() => this.close());

		const draw = (): void => {
			list.empty();
			for (const row of state.rows()) this.drawRow(list, row, state, draw);
			confirm.setDisabled(!state.canConfirm());
			confirm.buttonEl.toggleClass('is-hidden', !this.multiple);
		};
		search.addEventListener('input', () => {
			void state.setQuery(search.value).then(draw);
		});
		search.addEventListener('keydown', (e) => {
			if (e.key !== 'Enter') return;
			const first = state.rows()[0];
			if (first) this.activate(first, state, draw);
		});
		if (this.multiple) keys.onSubmit('mod', () => state.canConfirm() && this.finish(state));
		draw();
		search.focus();
	}

	private drawRow(list: HTMLElement, row: PickerRow, state: PickerState, redraw: () => void): void {
		const el = list.createDiv({ cls: 'schema-manager-picker-row' });
		if (row.kind === 'create') {
			el.addClass('is-create');
			el.setText(row.label);
		} else {
			if (this.multiple) el.createEl('input', { type: 'checkbox' }).checked = row.selected;
			el.createSpan({ text: row.ref.name });
			if (row.recent) el.createSpan({ cls: 'schema-manager-picker-recent', text: 'Recent' });
		}
		el.tabIndex = 0;
		el.addEventListener('click', () => this.activate(row, state, redraw));
		el.addEventListener('keydown', (e) => {
			if (e.key !== 'Enter' && !(e.key === ' ' && this.multiple)) return;
			e.preventDefault();
			this.activate(row, state, redraw);
		});
	}

	private activate(row: PickerRow, state: PickerState, redraw: () => void): void {
		if (row.kind === 'create') {
			if (state.chooseCreate()) this.finish(state);
			return;
		}
		state.toggle(row.ref);
		if (this.multiple) redraw();
		else this.finish(state);
	}

	private finish(state: PickerState): void {
		this.result = state.result();
		this.close();
	}
}
