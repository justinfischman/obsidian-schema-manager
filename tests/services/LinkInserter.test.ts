import { describe, expect, it, vi } from 'vitest';
import { EntityRef } from '../../src/domain/EntityRef';
import { LinkInserter, formatLink, formatLinks } from '../../src/services/LinkInserter';

const ref = (path: string, name: string): EntityRef => new EntityRef('person', path, name);
const alice = ref('People/Alice.md', 'Alice');
const bob = ref('People/Bob.md', 'Bob');

describe('formatLink', () => {
	it('formats as [[path|name]]', () => {
		expect(formatLink(alice)).toBe('[[People/Alice|Alice]]');
	});

	it('neutralizes characters that break wikilinks', () => {
		const nasty = ref('A/x|y#z^w.md', 'a|b [[c]]#d^e\nf');
		expect(formatLink(nasty)).toBe('[[A/x y z w|a b c d e f]]');
	});
});

describe('formatLinks', () => {
	it('joins by separator', () => {
		expect(formatLinks([alice, bob], 'newline')).toBe('[[People/Alice|Alice]]\n[[People/Bob|Bob]]');
		expect(formatLinks([alice, bob], 'comma')).toBe('[[People/Alice|Alice]], [[People/Bob|Bob]]');
		expect(formatLinks([alice, bob], 'bullet-list')).toBe(
			'- [[People/Alice|Alice]]\n- [[People/Bob|Bob]]',
		);
	});
});

describe('LinkInserter', () => {
	it('inserts at the cursor when an editor accepts it', async () => {
		const editor = { insertAtCursor: vi.fn(() => true) };
		const clipboard = { writeText: vi.fn() };
		const notifier = { info: vi.fn(), error: vi.fn() };
		await new LinkInserter(editor, clipboard, notifier).insert([alice], 'comma');
		expect(editor.insertAtCursor).toHaveBeenCalledWith('[[People/Alice|Alice]]');
		expect(clipboard.writeText).not.toHaveBeenCalled();
	});

	it('copies to the clipboard and notifies when there is no editor', async () => {
		const clipboard = { writeText: vi.fn(() => Promise.resolve()) };
		const notifier = { info: vi.fn(), error: vi.fn() };
		await new LinkInserter(undefined, clipboard, notifier).insert([alice, bob], 'comma');
		expect(clipboard.writeText).toHaveBeenCalledWith('[[People/Alice|Alice]], [[People/Bob|Bob]]');
		expect(notifier.info).toHaveBeenCalledTimes(1);
	});

	it('falls back to the clipboard when the editor returns false', async () => {
		const editor = { insertAtCursor: vi.fn(() => false) };
		const clipboard = { writeText: vi.fn(() => Promise.resolve()) };
		const notifier = { info: vi.fn(), error: vi.fn() };
		await new LinkInserter(editor, clipboard, notifier).insert([alice], 'newline');
		expect(clipboard.writeText).toHaveBeenCalledWith('[[People/Alice|Alice]]');
	});

	it('notifies an error and does not throw when the clipboard fails', async () => {
		const clipboard = { writeText: vi.fn(() => Promise.reject(new Error('denied'))) };
		const notifier = { info: vi.fn(), error: vi.fn() };
		await expect(
			new LinkInserter(undefined, clipboard, notifier).insert([alice], 'newline'),
		).resolves.toBeUndefined();
		expect(notifier.error).toHaveBeenCalledTimes(1);
		expect(notifier.info).not.toHaveBeenCalled();
	});
});
