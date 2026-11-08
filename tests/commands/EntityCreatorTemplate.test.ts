import { describe, expect, it } from 'vitest';
import { EntityCreator } from '../../src/commands/EntityCreator';
import { InlineSuggestEngine, type EditorPoint, type InlineEditorPort } from '../../src/editor/InlineSuggestEngine';
import { EntitySuggestions } from '../../src/services/EntitySuggestions';
import { InlineEntityParser } from '../../src/services/InlineEntityParser';
import { bookType, createFixture } from './CommandFixture';

const TEMPLATE_PATH = 'Templates/Book.md';
const templated = (): ReturnType<typeof bookType> => bookType({ templatePath: TEMPLATE_PATH });

function fixture() {
	const f = createFixture([templated()]);
	f.vault.seedNote(TEMPLATE_PATH, { title: 'From template' }, 'TEMPLATE BODY');
	f.script.edit = { pages: 300 };
	return f;
}

describe('EntityCreator with a type template', () => {
	it('uses the rendered template as the note content', async () => {
		const f = fixture();
		const created = await new EntityCreator(f.context).create(templated(), 'Dune');
		expect(created?.ref.path).toBe('Books/Dune.md');
		expect(f.vault.bodyOf('Books/Dune.md')).toContain('TEMPLATE BODY');
		expect(await f.vault.frontmatter.read('Books/Dune.md')).toMatchObject({ title: 'From template' });
	});

	it('still saves the form values and stamps the type key the template lacks', async () => {
		const f = fixture();
		const created = await new EntityCreator(f.context).create(templated(), 'Dune');
		expect(created?.valuesSaved).toBe(true);
		expect(await f.vault.frontmatter.read('Books/Dune.md')).toMatchObject({
			entityType: 'book',
			pages: 300,
			title: 'From template',
		});
		expect(f.vault.bodyOf('Books/Dune.md')).toContain('TEMPLATE BODY');
	});

	it('lets form values override template values and keeps a type key the template has', async () => {
		const f = fixture();
		f.vault.seedNote(TEMPLATE_PATH, { title: 'From template', entityType: 'book' }, 'TEMPLATE BODY');
		f.script.edit = { pages: 1, title: 'Typed' };
		await new EntityCreator(f.context).create(templated(), 'Dune');
		expect(await f.vault.frontmatter.read('Books/Dune.md')).toMatchObject({ entityType: 'book', title: 'Typed' });
	});

	it('keeps generated frontmatter and does not read a template when templatePath is absent', async () => {
		const f = createFixture();
		f.vault.seedNote(TEMPLATE_PATH, {}, 'TEMPLATE BODY');
		f.script.edit = { pages: 1 };
		await new EntityCreator(f.context).create(bookType(), 'Dune');
		expect(f.vault.bodyOf('Books/Dune.md')).not.toContain('TEMPLATE BODY');
		expect(await f.vault.frontmatter.read('Books/Dune.md')).toMatchObject({ entityType: 'book', pages: 1 });
	});

	it('creates nothing and says so when the template is missing', async () => {
		const f = createFixture([templated()]);
		const created = await new EntityCreator(f.context).create(templated(), 'Dune');
		expect(created).toBeUndefined();
		expect(await f.vault.reader.exists('Books/Dune.md')).toBe(false);
		expect(f.notifier.errors).toHaveLength(1);
		expect(f.notifier.errors[0]).toContain('Could not create Book');
		expect(f.notifier.errors[0]).toContain('Template not found: Templates/Book.md');
	});

	it('creates nothing and says so when the template path is unsafe', async () => {
		const unsafe = bookType({ templatePath: '../outside.md' });
		const f = createFixture([unsafe]);
		expect(await new EntityCreator(f.context).create(unsafe, 'Dune')).toBeUndefined();
		expect(await f.vault.reader.exists('Books/Dune.md')).toBe(false);
		expect(f.notifier.errors.join(' ')).toContain('Could not create Book');
	});

	it('does not open the property form when the template fails', async () => {
		const f = createFixture([templated()]);
		let asked = false;
		f.context.dialogs.edit.edit = async () => ((asked = true), { pages: 1 });
		await new EntityCreator(f.context).create(templated(), 'Dune');
		expect(asked).toBe(false);
	});

	it('suffixes the name when the note exists and keeps the template content', async () => {
		const f = fixture();
		f.vault.seedNote('Books/Dune.md', { entityType: 'book' }, 'original');
		const created = await new EntityCreator(f.context).create(templated(), 'Dune');
		expect(created?.ref.path).toBe('Books/Dune 2.md');
		expect(f.vault.bodyOf('Books/Dune.md')).toBe('original');
		expect(f.vault.bodyOf('Books/Dune 2.md')).toContain('TEMPLATE BODY');
	});

	it('keeps the template note and flags valuesSaved false when saving values fails', async () => {
		const f = fixture();
		f.vault.failOn('updateFrontmatter');
		const created = await new EntityCreator(f.context).create(templated(), 'Dune');
		expect(created?.valuesSaved).toBe(false);
		expect(f.vault.bodyOf('Books/Dune.md')).toContain('TEMPLATE BODY');
	});

	it('is what the inline popup create path uses', async () => {
		const f = fixture();
		const type = templated();
		const engine = new InlineSuggestEngine({
			parser: new InlineEntityParser(() => [type]),
			suggestions: new EntitySuggestions(),
			creator: new EntityCreator(f.context),
			types: () => [type],
			getType: (id) => (id === type.id ? type : undefined),
			listEntities: () => Promise.resolve([]),
			settings: () => ({ inlineTrigger: '@@', linkStyle: 'wikilink' }),
			notifier: f.notifier,
		});
		const lines = ['@@book:Emma'];
		const editor: InlineEditorPort = {
			getLine: (line) => lines[line] ?? '',
			replaceRange: (text, from: EditorPoint, to: EditorPoint) => {
				lines[from.line] = (lines[from.line] ?? '').slice(0, from.ch) + text + (lines[from.line] ?? '').slice(to.ch);
			},
			setCursor: () => undefined,
		};
		const match = engine.locate('@@book:Emma');
		if (match === undefined) throw new Error('no match');
		await engine.apply({ kind: 'create', typeId: 'book', name: 'Emma', label: 'Create "Emma"' }, match, 0, editor);
		expect(f.vault.bodyOf('Books/Emma.md')).toContain('TEMPLATE BODY');
		expect(lines[0]).toBe('[[Emma]]');
	});
});
