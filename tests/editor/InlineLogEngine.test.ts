import { describe, expect, it, vi } from 'vitest';
import { InlineLogEngine, type InlineLogDeps } from '../../src/editor/InlineLogEngine';
import type { InlineEditorPort } from '../../src/editor/InlineSuggestEngine';
import { InlineLogParser } from '../../src/services/InlineLogParser';
import { DEFAULT_SETTINGS } from '../../src/settings';
import { expenseType, notesType } from '../domain/logs/fixtures';

class FakeEditor implements InlineEditorPort {
	cursor = { line: 0, ch: 0 };
	constructor(public lines: string[]) {}
	getLine(line: number): string {
		return this.lines[line] ?? '';
	}
	replaceRange(replacement: string, from: { line: number; ch: number }, to: { line: number; ch: number }): void {
		const text = this.getLine(from.line);
		this.lines[from.line] = text.slice(0, from.ch) + replacement + text.slice(to.ch);
	}
	setCursor(position: { line: number; ch: number }): void {
		this.cursor = position;
	}
}

function setup(compose: InlineLogDeps['compose'], settings = { inlineTrigger: '@@', logTrigger: '!!' }) {
	const types = [expenseType(), notesType()];
	const insert = vi.fn(async (_line: string) => undefined);
	const error = vi.fn();
	const engine = new InlineLogEngine({
		parser: new InlineLogParser(() => types),
		settings: () => settings,
		getType: (id) => types.find((t) => t.id === id),
		compose,
		insert,
		notifier: { info: vi.fn(), error },
	});
	return { engine, insert, error };
}

describe('InlineLogEngine', () => {
	it('locates the request and lists matching types, reading the trigger on every call', () => {
		const settings = { inlineTrigger: '@@', logTrigger: '!!' };
		const { engine } = setup(async () => undefined, settings);
		const match = engine.locate('- !!exp');
		expect(match).toMatchObject({ typed: '!!exp', parse: { start: 2, end: 7 } });
		expect(match && engine.suggest(match).map((s) => s.type.id)).toEqual(['expense']);
		settings.logTrigger = '$$';
		expect(engine.locate('- !!exp')).toBeUndefined();
		expect(engine.locate('$$exp')).toBeDefined();
	});

	it('removes the typed text and inserts the line after the form is submitted', async () => {
		const compose = vi.fn(async () => '- [ ] Lunch [logType:: expense]');
		const { engine, insert } = setup(compose);
		const editor = new FakeEditor(['Note !!expense Lunch']);
		const match = engine.locate('Note !!expense Lunch');
		const item = match && engine.suggest(match)[0];
		if (!match || !item) throw new Error('expected a match');
		await engine.apply(item, match, 0, editor);
		expect(compose).toHaveBeenCalledWith(expect.objectContaining({ id: 'expense' }), 'Lunch');
		expect(editor.lines[0]).toBe('Note ');
		expect(editor.cursor).toEqual({ line: 0, ch: 5 });
		expect(insert).toHaveBeenCalledWith('- [ ] Lunch [logType:: expense]');
	});

	it('leaves the note unchanged when the form is cancelled', async () => {
		const { engine, insert } = setup(async () => undefined);
		const editor = new FakeEditor(['!!expense']);
		const match = engine.locate('!!expense');
		const item = match && engine.suggest(match)[0];
		if (!match || !item) throw new Error('expected a match');
		await engine.apply(item, match, 0, editor);
		expect(editor.lines[0]).toBe('!!expense');
		expect(insert).not.toHaveBeenCalled();
	});

	it('does not remove text that changed while the form was open, but still inserts', async () => {
		const { engine, insert } = setup(async () => 'LINE');
		const editor = new FakeEditor(['!!expense']);
		const match = engine.locate('!!expense');
		const item = match && engine.suggest(match)[0];
		if (!match || !item) throw new Error('expected a match');
		editor.lines[0] = 'something else';
		await engine.apply(item, match, 0, editor);
		expect(editor.lines[0]).toBe('something else');
		expect(insert).toHaveBeenCalledWith('LINE');
	});

	it('reports a failure instead of throwing', async () => {
		const { engine, error } = setup(async () => {
			throw new Error('boom');
		});
		const match = engine.locate('!!expense');
		const item = match && engine.suggest(match)[0];
		if (!match || !item) throw new Error('expected a match');
		await engine.apply(item, match, 0, new FakeEditor(['!!expense']));
		expect(error).toHaveBeenCalledWith('Could not insert the log line. boom');
	});

	it('offers nothing when no log types exist', () => {
		const engine = new InlineLogEngine({
			parser: new InlineLogParser(() => []),
			settings: () => DEFAULT_SETTINGS,
			getType: () => undefined,
			compose: async () => undefined,
			insert: async () => undefined,
			notifier: { info: vi.fn(), error: vi.fn() },
		});
		const match = engine.locate('!!');
		expect(match && engine.suggest(match)).toEqual([]);
	});
});
