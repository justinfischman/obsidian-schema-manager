import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LogTypesSection, describeLogTypeRow, type LogTypeRow, type LogTypesSource } from '../../../src/ui/settings/LogTypesSection';

interface FakeButton {
	text: string;
	warning: boolean;
	click: (() => unknown) | undefined;
}

interface FakeRow {
	name: string;
	desc: string;
	buttons: FakeButton[];
}

const rows: FakeRow[] = [];

vi.mock('obsidian', () => {
	class ButtonStub implements FakeButton {
		text = '';
		warning = false;
		click: (() => unknown) | undefined;
		setButtonText(text: string): this {
			this.text = text;
			return this;
		}
		setCta(): this {
			return this;
		}
		setWarning(): this {
			this.warning = true;
			return this;
		}
		onClick(callback: () => unknown): this {
			this.click = callback;
			return this;
		}
	}
	class Setting {
		private readonly row: FakeRow = { name: '', desc: '', buttons: [] };
		constructor() {
			rows.push(this.row);
		}
		setName(name: string): this {
			this.row.name = name;
			return this;
		}
		setDesc(desc: string): this {
			this.row.desc = desc;
			return this;
		}
		setHeading(): this {
			return this;
		}
		addButton(callback: (button: ButtonStub) => void): this {
			const button = new ButtonStub();
			this.row.buttons.push(button);
			callback(button);
			return this;
		}
	}
	return { Setting };
});

/** A container whose `empty` forgets the rows drawn into the list, like the DOM does. */
function container(): HTMLElement {
	let listStart = 0;
	const list = {
		empty: () => {
			rows.length = listStart;
		},
	};
	return {
		createDiv: () => {
			listStart = rows.length;
			return list;
		},
	} as unknown as HTMLElement;
}

describe('LogTypesSection', () => {
	let data: LogTypeRow[];
	let calls: string[];
	let source: LogTypesSource;

	beforeEach(() => {
		rows.length = 0;
		calls = [];
		data = [{ id: 'expense', name: 'Expense', isTask: true, fieldCount: 1 }];
		source = {
			rows: () => data,
			create: () => {
				calls.push('create');
				data = [...data, { id: 'note', name: 'Note', isTask: false, fieldCount: 2 }];
				return Promise.resolve();
			},
			edit: (id) => {
				calls.push(`edit ${id}`);
				return Promise.resolve();
			},
			copyQuery: (id) => {
				calls.push(`copy ${id}`);
				return Promise.resolve();
			},
			remove: (id) => {
				calls.push(`remove ${id}`);
				data = data.filter((row) => row.id !== id);
				return Promise.resolve();
			},
		};
		new LogTypesSection(source).render(container());
	});

	const listed = (): string[] => rows.filter((r) => r.buttons.some((b) => b.text === 'Edit')).map((r) => r.name);
	const button = (rowName: string, text: string): FakeButton | undefined =>
		rows.find((r) => r.name === rowName)?.buttons.find((b) => b.text === text);

	it('lists the types with a description', () => {
		expect(listed()).toEqual(['Expense']);
		expect(rows.find((r) => r.name === 'Expense')?.desc).toBe('Task line, 1 field.');
		expect(describeLogTypeRow({ id: 'a', name: 'A', isTask: false, fieldCount: 2 })).toBe('Bullet line, 2 fields.');
	});

	it('adds a type and redraws the list', async () => {
		const add = rows.flatMap((r) => r.buttons).find((b) => b.text === 'Add log type');
		await add?.click?.();
		expect(calls).toEqual(['create']);
		expect(listed()).toEqual(['Expense', 'Note']);
	});

	it('edits the chosen type', async () => {
		await button('Expense', 'Edit')?.click?.();
		expect(calls).toEqual(['edit expense']);
	});

	it('copies the queries of the chosen type', async () => {
		await button('Expense', 'Copy query')?.click?.();
		expect(calls).toEqual(['copy expense']);
	});

	it('deletes the chosen type and redraws the list', async () => {
		expect(button('Expense', 'Delete')?.warning).toBe(true);
		await button('Expense', 'Delete')?.click?.();
		expect(calls).toEqual(['remove expense']);
		expect(listed()).toEqual([]);
		expect(rows.at(-1)?.desc).toBe('None yet. Use the button above.');
	});
});
