/** How a submit shortcut is triggered. `plain` is Enter in a single-line field; `mod` is Ctrl or Cmd with Enter. */
export type SubmitChord = 'plain' | 'mod';

const ROW_SELECTOR = '.schema-manager-picker-row';

/** Keyboard behavior shared by modals: an instructions footer, submit shortcuts and arrow-key list navigation. Esc is handled by Obsidian's Modal. */
export class ModalKeyboard {
	constructor(private readonly root: HTMLElement) {}

	/** Adds a one-line instructions footer. Sentence case, no markup. */
	hint(text: string): HTMLElement {
		return this.root.createDiv({ cls: 'schema-manager-modal-hint', text });
	}

	/** Runs `submit` on Enter (single-line inputs only) or on Ctrl/Cmd+Enter (anywhere except buttons). */
	onSubmit(chord: SubmitChord, submit: () => void): void {
		this.root.addEventListener('keydown', (event: KeyboardEvent) => {
			if (event.key !== 'Enter' || event.isComposing || event.defaultPrevented) return;
			const target = event.target;
			if (!(target instanceof HTMLElement)) return;
			if (chord === 'mod') {
				if (!(event.ctrlKey || event.metaKey) || target.instanceOf(HTMLButtonElement)) return;
			} else if (!ModalKeyboard.isSingleLineInput(target)) {
				return;
			}
			event.preventDefault();
			submit();
		});
	}

	/** Lets ArrowDown/ArrowUp move focus between picker rows; ArrowUp on the first row returns to `entry`. */
	navigateRows(list: HTMLElement, entry?: HTMLElement): void {
		const move = (event: KeyboardEvent): void => {
			if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
			const rows = Array.from(list.querySelectorAll<HTMLElement>(ROW_SELECTOR));
			const index = rows.findIndex((row) => row === document.activeElement);
			const down = event.key === 'ArrowDown';
			if (index === -1) {
				if (event.target !== entry || !down) return;
				rows[0]?.focus();
			} else if (!down && index === 0) {
				entry?.focus();
			} else {
				rows[Math.min(rows.length - 1, Math.max(0, index + (down ? 1 : -1)))]?.focus();
			}
			event.preventDefault();
		};
		list.addEventListener('keydown', move);
		entry?.addEventListener('keydown', move);
	}

	private static isSingleLineInput(target: HTMLElement): boolean {
		if (!(target.instanceOf(HTMLInputElement))) return false;
		return target.type !== 'checkbox' && target.type !== 'radio' && target.type !== 'button';
	}
}
