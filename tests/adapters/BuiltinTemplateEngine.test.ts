import { describe, expect, it } from 'vitest';
import { BuiltinTemplateEngine } from '../../src/adapters/BuiltinTemplateEngine';
import { EntityType } from '../../src/domain/EntityType';
import type { FrontmatterValue } from '../../src/domain/PropertyDefinition';
import { Schema } from '../../src/domain/Schema';
import { FixedClock } from '../fakes/FixedClock';

function entity(defaults: Record<string, FrontmatterValue | undefined> = {}): EntityType {
	const properties = Object.entries(defaults).map(([key, defaultValue]) => ({
		id: `id-${key}`,
		key,
		label: key,
		typeId: 'text',
		required: false,
		defaultValue,
		options: {},
	}));
	return new EntityType({ id: 'p', name: 'P', folder: 'P', schema: new Schema(1, properties) });
}

const engine = new BuiltinTemplateEngine(new FixedClock(new Date(2026, 10, 6, 9, 5)));

describe('BuiltinTemplateEngine', () => {
	it('renders title, name, date and time', async () => {
		const out = await engine.render(entity(), 'Ada', 'a {{title}} b {{ name }} c {{date}} d {{time}}');
		expect(out).toBe('a Ada b Ada c 2026-11-06 d 09:05');
	});

	it('renders property defaults and leaves unknown tokens', async () => {
		const type = entity({ status: 'open', count: 3, done: false, tags: ['a', 'b'], empty: undefined });
		const out = await engine.render(type, 'x', '---\nstatus: {{status}}\ncount: {{count}}\ndone: {{done}}\ntags: {{tags}}\nempty: {{empty}}\nz: {{nope}}\n---\n');
		expect(out).toBe('---\nstatus: open\ncount: 3\ndone: false\ntags: [a, b]\nempty: ""\nz: {{nope}}\n---\n');
	});

	it('quotes YAML-unsafe strings inside frontmatter only', async () => {
		const tpl = '---\ntitle: {{title}}\n---\n# {{title}}';
		expect(await engine.render(entity(), 'Re: plan #1', tpl)).toBe('---\ntitle: "Re: plan #1"\n---\n# Re: plan #1');
		expect(await engine.render(entity(), '-dash', tpl)).toContain('title: "-dash"');
		expect(await engine.render(entity(), 'true', tpl)).toContain('title: "true"');
		expect(await engine.render(entity(), 'plain name', tpl)).toContain('title: plain name');
	});

	it('escapes instead of re-quoting when the token is already inside quotes', async () => {
		const out = await engine.render(entity(), 'say "hi": ok', '---\ntitle: "{{title}}"\nalt: \'{{title}}\'\n---\n');
		expect(out).toBe('---\ntitle: "say \\"hi\\": ok"\nalt: \'say "hi": ok\'\n---\n');
	});

	it('leaves Templater tags untouched, including braces inside them', async () => {
		const tpl = '---\ntitle: "<% tp.file.title %>"\nx: <% "{{title}}" %>\n---\n{{title}}';
		expect(await engine.render(entity(), 'A', tpl)).toBe('---\ntitle: "<% tp.file.title %>"\nx: <% "{{title}}" %>\n---\nA');
	});

	it('does not throw on odd input', async () => {
		expect(await engine.render(entity(), '', '')).toBe('');
		expect(await engine.render(entity(), 'x', '{{ }} {{{title}}} {{')).toBe('{{ }} {x} {{');
		const odd: unknown = undefined;
		await expect(engine.render(entity(), 'x', odd as string)).resolves.toBeTypeOf('string');
	});
});
