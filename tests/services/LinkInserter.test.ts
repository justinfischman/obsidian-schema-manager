import { describe, expect, it, vi } from 'vitest';
import { EntityRef } from '../../src/domain/EntityRef';
import { LinkInserter, formatLink, formatLinks } from '../../src/services/LinkInserter';

const ref = (path: string, name: string): EntityRef => new EntityRef('person', path, name);
const alice = ref('People/Alice.md', 'Alice');
const bob = ref('People/Bob.md', 'Bob');

describe('formatLink', () => {
	it('formats each style', () => {
		expect(formatLink(alice, 'wikilink')).toBe('[[Alice]]');
		expect(formatLink(alice, 'alias')).toBe('[[People/Alice|Alice]]');
		expect(formatLink(alice, 'path')).toBe('[[People/Alice]]');
	});

	it('neutralizes characters that break wikilinks', () => {
		const nasty = ref('A/x|y#z^w.md', 'a|b [[c]]#d^e\nf');
		expect(formatLink(nasty, 'wikilink')).toBe('[[a b c d e f]]');
		expect(formatLink(nasty, 'alias')).toBe('[[A/x y z w|a b c d e f]]');
		expect(formatLink(nasty, 'path')).toBe('[[A/x y z w]]');
	});
});

describe('formatLinks', () => {
	it('joins by separator', () => {
		expect(formatLinks([alice, bob], 'wikilink', 'newline')).toBe('[[Alice]]\n[[Bob]]');
		expect(formatLinks([alice, bob], 'wikilink', 'comma')).toBe('[[Alice]], [[Bob]]');
		expect(formatLinks([alice, bob], 'wikilink', 'bullet-list')).toBe('- [[Alice]]\n- [[Bob]]');
	});
});

describe('LinkInserter', () => {
	it('inserts at the cursor when an editor accepts it', async () => {
		const editor = { insertAtCursor: vi.fn(() => true) };
		const clipboard = { writeText: vi.fn() };
		const notifier = { info: vi.fn(), error: vi.fn() };
		await new LinkInserter(editor, clipboard, notifier).insert([alice], 'wikilink', 'comma');
		expect(editor.insertAtCursor).toHaveBeenCalledWith('[[Alice]]');
		expect(clipboard.writeText).not.toHaveBeenCalled();
	});

	it('copies to the clipboard and notifies when there is no editor', async () => {
		const clipboard = { writeText: vi.fn(() => Promise.resolve()) };
		const notifier = { info: vi.fn(), error: vi.fn() };
		await new LinkInserter(undefined, clipboard, notifier).insert([alice, bob], 'path', 'comma');
		expect(clipboard.writeText).toHaveBeenCalledWith('[[People/Alice]], [[People/Bob]]');
		expect(notifier.info).toHaveBeenCalledTimes(1);
	});

	it('falls back to the clipboard when the editor returns false', async () => {
		const editor = { insertAtCursor: vi.fn(() => false) };
		const clipboard = { writeText: vi.fn(() => Promise.resolve()) };
		const notifier = { info: vi.fn(), error: vi.fn() };
		await new LinkInserter(editor, clipboard, notifier).insert([alice], 'wikilink', 'newline');
		expect(clipboard.writeText).toHaveBeenCalledWith('[[Alice]]');
	});

	it('notifies an error and does not throw when the clipboard fails', async () => {
		const clipboard = { writeText: vi.fn(() => Promise.reject(new Error('denied'))) };
		const notifier = { info: vi.fn(), error: vi.fn() };
		await expect(
			new LinkInserter(undefined, clipboard, notifier).insert([alice], 'wikilink', 'newline'),
		).resolves.toBeUndefined();
		expect(notifier.error).toHaveBeenCalledTimes(1);
		expect(notifier.info).not.toHaveBeenCalled();
	});
});
