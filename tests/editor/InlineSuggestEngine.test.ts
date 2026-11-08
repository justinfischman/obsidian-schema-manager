import { describe, expect, it, vi } from 'vitest';
import type { CreatedEntity } from '../../src/commands/EntityCreator';
import { EntityRef } from '../../src/domain/EntityRef';
import { EntityType } from '../../src/domain/EntityType';
import { Schema } from '../../src/domain/Schema';
import {
	InlineSuggestEngine,
	type EditorPoint,
	type InlineEditorPort,
	type InlineMatch,
} from '../../src/editor/InlineSuggestEngine';
import { EntitySuggestions, type EntitySuggestion } from '../../src/services/EntitySuggestions';
import { InlineEntityParser } from '../../src/services/InlineEntityParser';
import type { LinkStyle } from '../../src/settings';
import { RecordingNotifier } from '../fakes/RecordingNotifier';

const book = new EntityType({ id: 'book', name: 'Book', folder: 'Books', schema: new Schema(1, []) });
const film = new EntityType({ id: 'film', name: 'Film', folder: 'Films', schema: new Schema(1, []) });
const dune = new EntityRef('book', 'Books/Dune.md', 'Dune');

class FakeEditor implements InlineEditorPort {
	cursor: EditorPoint = { line: 0, ch: 0 };
	constructor(public lines: string[]) {}
	getLine(line: number): string {
		return this.lines[line] ?? '';
	}
	replaceRange(replacement: string, from: EditorPoint, to: EditorPoint): void {
		const text = this.getLine(from.line);
		this.lines[from.line] = text.slice(0, from.ch) + replacement + text.slice(to.ch);
	}
	setCursor(position: EditorPoint): void {
		this.cursor = position;
	}
}

interface Options {
	trigger?: string;
	linkStyle?: LinkStyle;
	created?: CreatedEntity | undefined;
	entities?: EntityRef[];
}

function setup(options: Options = {}) {
	const settings = { inlineTrigger: options.trigger ?? '@@', linkStyle: options.linkStyle ?? 'wikilink' };
	const notifier = new RecordingNotifier();
	const create = vi.fn((): Promise<CreatedEntity | undefined> => Promise.resolve(
		'created' in options ? options.created : { ref: new EntityRef('book', 'Books/Emma.md', 'Emma'), valuesSaved: true },
	));
	const types = [book, film];
	const engine = new InlineSuggestEngine({
		parser: new InlineEntityParser(() => types),
		suggestions: new EntitySuggestions(),
		creator: { create },
		types: () => types,
		getType: (id) => types.find((t) => t.id === id),
		listEntities: (typeId) => Promise.resolve(typeId === 'book' ? (options.entities ?? [dune]) : []),
		settings: () => settings,
		notifier,
	});
	return { engine, settings, notifier, create };
}

function located(engine: InlineSuggestEngine, text: string): InlineMatch {
	const match = engine.locate(text);
	if (match === undefined) throw new Error(`no match for ${text}`);
	return match;
}

describe('InlineSuggestEngine.locate', () => {
	it('finds a request and returns what was typed', () => {
		const { engine } = setup();
		const match = located(engine, 'see @@book:Du');
		expect(match.typed).toBe('@@book:Du');
		expect(match.parse).toMatchObject({ stage: 'name', typeId: 'book', name: 'Du', start: 4, end: 13 });
	});

	it('reads the trigger from settings on every call', () => {
		const { engine, settings } = setup();
		expect(engine.locate('##book:Du')).toBeUndefined();
		settings.inlineTrigger = '##';
		expect(engine.locate('##book:Du')?.typed).toBe('##book:Du');
		expect(engine.locate('@@book:Du')).toBeUndefined();
	});

	it('gives nothing without a trigger or for an unknown type', () => {
		const { engine } = setup();
		expect(engine.locate('plain text')).toBeUndefined();
		expect(engine.locate('@@nope:Du')).toBeUndefined();
	});
});

describe('InlineSuggestEngine.suggest', () => {
	it('lists types first, then entities and Create', async () => {
		const { engine } = setup();
		expect((await engine.suggest(located(engine, '@@'))).map((i) => i.label)).toEqual(['Book', 'Film']);
		const items = await engine.suggest(located(engine, '@@book:Du'));
		expect(items.map((i) => i.kind)).toEqual(['open', 'create']);
	});
});

describe('InlineSuggestEngine.replacementFor', () => {
	const typeItem: EntitySuggestion = { kind: 'type', typeId: 'book', label: 'Book', completion: 'book:' };
	const openItem: EntitySuggestion = { kind: 'open', ref: dune, label: 'Dune' };

	it('completes the type after the trigger and keeps the trigger', () => {
		const { engine } = setup();
		const match = located(engine, 'a @@bo');
		expect(engine.replacementFor(typeItem, match)).toEqual({ from: 4, to: 6, text: 'book:' });
	});

	it('replaces the whole request with a link in each style', () => {
		for (const [style, text] of [
			['wikilink', '[[Dune]]'],
			['alias', '[[Books/Dune|Dune]]'],
			['path', '[[Books/Dune]]'],
		] as const) {
			const { engine } = setup({ linkStyle: style });
			const match = located(engine, 'a @@book:Du');
			expect(engine.replacementFor(openItem, match)).toEqual({ from: 2, to: 11, text });
		}
	});

	it('uses the current link style at selection time', () => {
		const { engine, settings } = setup();
		const match = located(engine, '@@book:Du');
		settings.linkStyle = 'path';
		expect(engine.replacementFor(openItem, match)?.text).toBe('[[Books/Dune]]');
	});

	it('has no replacement for Create before the note exists', () => {
		const { engine } = setup();
		const create: EntitySuggestion = { kind: 'create', typeId: 'book', name: 'Emma', label: 'Create "Emma"' };
		expect(engine.replacementFor(create, located(engine, '@@book:Emma'))).toBeUndefined();
	});
});

describe('InlineSuggestEngine.apply', () => {
	const create: EntitySuggestion = { kind: 'create', typeId: 'book', name: 'Emma', label: 'Create "Emma"' };

	it('inserts a link for an existing entity and moves the cursor after it', async () => {
		const { engine, create: creator } = setup();
		const editor = new FakeEditor(['x', 'see @@book:Du and more']);
		const match = located(engine, 'see @@book:Du');
		await engine.apply({ kind: 'open', ref: dune, label: 'Dune' }, match, 1, editor);
		expect(editor.lines[1]).toBe('see [[Dune]] and more');
		expect(editor.cursor).toEqual({ line: 1, ch: 12 });
		expect(creator).not.toHaveBeenCalled();
	});

	it('completes a type without creating anything', async () => {
		const { engine, create: creator } = setup();
		const editor = new FakeEditor(['@@bo']);
		await engine.apply({ kind: 'type', typeId: 'book', label: 'Book', completion: 'book:' }, located(engine, '@@bo'), 0, editor);
		expect(editor.lines[0]).toBe('@@book:');
		expect(editor.cursor).toEqual({ line: 0, ch: 7 });
		expect(creator).not.toHaveBeenCalled();
	});

	it('creates the note through the create path, then links it', async () => {
		const { engine, create: creator } = setup({ linkStyle: 'alias' });
		const editor = new FakeEditor(['@@book:Emma']);
		await engine.apply(create, located(engine, '@@book:Emma'), 0, editor);
		expect(creator).toHaveBeenCalledWith(book, 'Emma');
		expect(editor.lines[0]).toBe('[[Books/Emma|Emma]]');
	});

	it('leaves the typed text alone when creation is cancelled', async () => {
		const { engine } = setup({ created: undefined });
		const editor = new FakeEditor(['@@book:Emma']);
		await engine.apply(create, located(engine, '@@book:Emma'), 0, editor);
		expect(editor.lines[0]).toBe('@@book:Emma');
	});

	it('does not overwrite text that changed while the note was being created', async () => {
		const { engine, notifier } = setup();
		const editor = new FakeEditor(['@@book:Emma']);
		const match = located(engine, '@@book:Emma');
		editor.lines[0] = 'something else entirely';
		await engine.apply(create, match, 0, editor);
		expect(editor.lines[0]).toBe('something else entirely');
		expect(notifier.infos).toEqual(['Created Emma. The text changed, so no link was inserted.']);
	});

	it('reports an unknown type for Create and changes nothing', async () => {
		const { engine, notifier, create: creator } = setup();
		const editor = new FakeEditor(['@@book:Emma']);
		await engine.apply({ ...create, typeId: 'gone' }, located(engine, '@@book:Emma'), 0, editor);
		expect(notifier.errors).toEqual(['Unknown entity type: gone']);
		expect(creator).not.toHaveBeenCalled();
		expect(editor.lines[0]).toBe('@@book:Emma');
	});

	it('skips Create when the located name is newer than the item', async () => {
		const { engine, notifier, create: creator } = setup();
		const editor = new FakeEditor(['@@book:Emmaa']);
		await engine.apply(create, located(engine, '@@book:Emmaa'), 0, editor);
		expect(creator).not.toHaveBeenCalled();
		expect(editor.lines[0]).toBe('@@book:Emmaa');
		expect(notifier.infos).toEqual(['The text changed, so nothing was created. Select the suggestion again.']);
	});

	it('reports a failed create and leaves the text alone', async () => {
		const { engine, notifier, create: creator } = setup();
		creator.mockRejectedValueOnce(new Error('disk full'));
		const editor = new FakeEditor(['@@book:Emma']);
		await expect(engine.apply(create, located(engine, '@@book:Emma'), 0, editor)).resolves.toBeUndefined();
		expect(notifier.errors).toEqual(['Could not finish the suggestion. disk full']);
		expect(editor.lines[0]).toBe('@@book:Emma');
	});

	it('reports a failure from the editor', async () => {
		const { engine, notifier } = setup();
		const editor = new FakeEditor(['@@book:Du']);
		editor.replaceRange = () => {
			throw new Error('editor closed');
		};
		await engine.apply({ kind: 'open', ref: dune, label: 'Dune' }, located(engine, '@@book:Du'), 0, editor);
		expect(notifier.errors).toEqual(['Could not finish the suggestion. editor closed']);
	});
});
