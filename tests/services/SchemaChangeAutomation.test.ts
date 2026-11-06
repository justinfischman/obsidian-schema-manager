import { describe, expect, it } from 'vitest';
import type { EntityType } from '../../src/domain/EntityType';
import { SchemaChangeAutomation, type AutomationFlags } from '../../src/services/SchemaChangeAutomation';
import { bookType, createFixture, type CommandFixture } from '../commands/CommandFixture';

function changed(f: CommandFixture, type: EntityType): void {
	const newer = bookType({ templatePath: type.templatePath, basePath: type.basePath });
	f.events.emit('schema-changed', { entityType: newer, diff: type.schema.diff(newer.schema) });
}

function build(f: CommandFixture, flags?: () => AutomationFlags): SchemaChangeAutomation {
	return new SchemaChangeAutomation(f.events, f.templateSync, f.baseGenerator, f.notifier, flags);
}

const TYPE = bookType({ templatePath: 'Templates/Book.md', basePath: 'Bases/Book.base' });
/** Lets the fire-and-forget handler chain finish. */
async function settle(): Promise<void> {
	for (let i = 0; i < 100; i++) await Promise.resolve();
}

describe('SchemaChangeAutomation', () => {
	it('syncs the template and regenerates the base by default', async () => {
		const f = createFixture([TYPE]);
		build(f).start();
		changed(f, TYPE);
		await settle();
		expect(await f.vault.exists('Templates/Book.md')).toBe(true);
		expect(await f.vault.exists('Bases/Book.base')).toBe(true);
	});

	it('honours each flag independently', async () => {
		const f = createFixture([TYPE]);
		build(f, () => ({ syncTemplatesOnChange: false, regenerateBasesOnChange: true })).start();
		changed(f, TYPE);
		await settle();
		expect(await f.vault.exists('Templates/Book.md')).toBe(false);
		expect(await f.vault.exists('Bases/Book.base')).toBe(true);
	});

	it('does nothing when both flags are off, and stops after unsubscribe', async () => {
		const f = createFixture([TYPE]);
		build(f, () => ({ syncTemplatesOnChange: false, regenerateBasesOnChange: false })).start();
		changed(f, TYPE);
		const g = createFixture([TYPE]);
		build(g).start()();
		changed(g, TYPE);
		await settle();
		for (const x of [f, g]) expect(await x.vault.exists('Templates/Book.md')).toBe(false);
	});

	it('reports damaged templates and edited bases via the notifier', async () => {
		const f = createFixture([TYPE]);
		f.vault.seedNote('Templates/Book.md', {}, '---\n# schema-manager:start\n');
		f.vault.seedNote('Bases/Book.base', {}, 'mine');
		f.vault.seedNote('Bases/Book.generated.base', {}, 'also mine');
		await build(f).handle({ entityType: TYPE, diff: TYPE.schema.diff(TYPE.schema) });
		expect(f.notifier.errors).toHaveLength(2);
		expect(f.notifier.errors[0]).toContain('Template of Book was not updated');
		expect(f.notifier.errors[1]).toContain('both have edits');
	});

	it('never throws, even when the flag getter or a service throws', async () => {
		const f = createFixture([bookType({ templatePath: 'Templates/Book.md', basePath: '../bad.base' })]);
		const event = { entityType: f.context.schemas.list()[0] as EntityType, diff: TYPE.schema.diff(TYPE.schema) };
		await expect(build(f).handle(event)).resolves.toBeUndefined();
		expect(f.notifier.errors.some((e) => e.includes('base of Book'))).toBe(true);
		const broken = build(f, () => {
			throw new Error('boom');
		});
		await expect(broken.handle(event)).resolves.toBeUndefined();
		expect(f.notifier.errors.at(-1)).toContain('boom');
	});
});
