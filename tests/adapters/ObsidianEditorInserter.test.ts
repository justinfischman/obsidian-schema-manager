import { describe, expect, it } from 'vitest';
import { ObsidianEditorInserter, type ActiveEditor } from '../../src/adapters/ObsidianEditorInserter';
import { InMemoryVault } from '../fakes/InMemoryVault';

/** A one-line editor with a selection, mimicking Obsidian: replaceSelection replaces the selected range. */
class FakeEditor implements ActiveEditor {
	constructor(
		public text: string,
		private from: number,
		private to: number,
	) {}

	getCursor(): { line: number; ch: number } {
		return { line: 0, ch: this.to };
	}

	getLine(): string {
		return this.text;
	}

	setCursor(position: { readonly line: number; readonly ch: number }): void {
		this.from = position.ch;
		this.to = position.ch;
	}

	replaceSelection(text: string): void {
		this.text = this.text.slice(0, this.from) + text + this.text.slice(this.to);
		this.from = this.to = this.from + text.length;
	}
}

function setup(editor: ActiveEditor | undefined): { vault: InMemoryVault; inserter: ObsidianEditorInserter } {
	const vault = new InMemoryVault();
	return { vault, inserter: new ObsidianEditorInserter(() => editor, vault.reader, vault.writer) };
}

describe('ObsidianEditorInserter.insertAtCursor', () => {
	it('inserts after the selection and keeps the selected text', () => {
		const editor = new FakeEditor('hello world', 0, 5);
		const { inserter } = setup(editor);
		expect(inserter.insertAtCursor('!')).toBe(true);
		expect(editor.text).toBe('hello! world');
	});

	it('inserts at the cursor when nothing is selected', () => {
		const editor = new FakeEditor('ab', 1, 1);
		expect(setup(editor).inserter.insertAtCursor('-')).toBe(true);
		expect(editor.text).toBe('a-b');
	});

	it('returns false when no editor is active', () => {
		expect(setup(undefined).inserter.insertAtCursor('x')).toBe(false);
	});
});

describe('ObsidianEditorInserter.insertLineAtCursor', () => {
	it('starts a new line after a selection so the line is a list item', () => {
		const editor = new FakeEditor('keepme', 0, 6);
		expect(setup(editor).inserter.insertLineAtCursor('- x')).toBe(true);
		expect(editor.text).toBe('keepme\n- x');
	});

	it('starts a new line when the cursor follows other text', () => {
		const editor = new FakeEditor('hello', 5, 5);
		setup(editor).inserter.insertLineAtCursor('- x');
		expect(editor.text).toBe('hello\n- x');
	});

	it('inserts in place on an empty line', () => {
		const editor = new FakeEditor('', 0, 0);
		setup(editor).inserter.insertLineAtCursor('- x');
		expect(editor.text).toBe('- x');
	});

	it('returns false when no editor is active', () => {
		expect(setup(undefined).inserter.insertLineAtCursor('x')).toBe(false);
	});
});

describe('ObsidianEditorInserter.appendToNote', () => {
	it('adds a newline before the line when the note does not end with one', async () => {
		const { vault, inserter } = setup(undefined);
		vault.seedNote('Daily/2026-01-01.md', {}, 'first');
		await inserter.appendToNote('Daily/2026-01-01.md', '- second');
		expect(vault.bodyOf('Daily/2026-01-01.md')).toBe('first\n- second\n');
	});

	it('does not add a blank line when the note already ends with a newline', async () => {
		const { vault, inserter } = setup(undefined);
		vault.seedNote('n.md', {}, 'first\n');
		await inserter.appendToNote('n.md', '- second');
		expect(vault.bodyOf('n.md')).toBe('first\n- second\n');
	});

	it('writes just the line into an empty note', async () => {
		const { vault, inserter } = setup(undefined);
		vault.seedNote('n.md');
		await inserter.appendToNote('n.md', '- only');
		expect(vault.bodyOf('n.md')).toBe('- only\n');
	});

	it('fails with a clear error for a missing note and creates nothing', async () => {
		const { vault, inserter } = setup(undefined);
		await expect(inserter.appendToNote('Daily/2026-01-01.md', '- x')).rejects.toThrow(
			'Cannot add the line: note Daily/2026-01-01.md does not exist',
		);
		expect(await vault.reader.exists('Daily/2026-01-01.md')).toBe(false);
		expect(await vault.reader.listNotes('')).toEqual([]);
		expect(vault.hasFolder('Daily')).toBe(false);
	});
});
