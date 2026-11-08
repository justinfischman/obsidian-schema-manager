import { describe, expect, it } from 'vitest';
import { ObsidianEditorInserter, type ActiveEditor } from '../../src/adapters/ObsidianEditorInserter';
import { InMemoryVault } from '../fakes/InMemoryVault';

function setup(editor: ActiveEditor | undefined): { vault: InMemoryVault; inserter: ObsidianEditorInserter } {
	const vault = new InMemoryVault();
	return { vault, inserter: new ObsidianEditorInserter(() => editor, vault.reader, vault.writer) };
}

describe('ObsidianEditorInserter.insertAtCursor', () => {
	it('replaces the selection with the text and reports success', () => {
		const calls: string[] = [];
		const { inserter } = setup({ replaceSelection: (text) => void calls.push(text) });
		expect(inserter.insertAtCursor('- [ ] x')).toBe(true);
		expect(calls).toEqual(['- [ ] x']);
	});

	it('returns false when no editor is active', () => {
		expect(setup(undefined).inserter.insertAtCursor('x')).toBe(false);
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
