import { describe, expect, it } from 'vitest';
import { ManageEntityTypesCommand } from '../../src/commands/manageEntityTypes';
import type { EntityType } from '../../src/domain/EntityType';
import { createFixture, type CommandFixture } from './CommandFixture';

function setup(name: string | undefined): { f: CommandFixture; seen: EntityType[] } {
	const f = createFixture();
	const seen: EntityType[] = [];
	f.script.choice = 'new';
	f.script.prompt = name;
	f.script.schemaEdit = (type) => (seen.push(type), type);
	return { f, seen };
}

const run = (f: CommandFixture): Promise<void> => new ManageEntityTypesCommand(f.context).run();

describe('creating an entity type', () => {
	it('aborts when the name prompt is cancelled', async () => {
		const { f, seen } = setup(undefined);
		await run(f);
		expect(seen).toEqual([]);
		expect(f.saved).toEqual([]);
	});

	it('rejects a name that duplicates an existing type', async () => {
		const { f, seen } = setup(' book ');
		const existing = f.context.schemas.list()[0]?.name ?? '';
		f.script.prompt = existing.toUpperCase();
		await run(f);
		expect(seen).toEqual([]);
		expect(f.saved).toEqual([]);
		expect(f.notifier.errors[0]).toContain('already exists');
	});

	it.each(['../escape', '..', '!!!', '   '])('rejects the unsafe name %j', async (name) => {
		const { f, seen } = setup(name);
		await run(f);
		expect(seen).toEqual([]);
		expect(f.saved).toEqual([]);
		expect(f.notifier.errors).toHaveLength(1);
	});

	it('opens the editor on a pre-filled type and saves the result', async () => {
		const { f, seen } = setup('Movie Night');
		await run(f);
		expect(seen[0]).toMatchObject({ id: 'movie-night', name: 'Movie Night', folder: 'Movie Night' });
		expect(f.saved.map((t) => t.id)).toEqual(['movie-night']);
		expect(f.context.schemas.get('movie-night')?.name).toBe('Movie Night');
	});

	it('suffixes the id when the slug is taken by another type', async () => {
		const { f, seen } = setup(undefined);
		const id = f.context.schemas.list()[0]?.id ?? '';
		f.script.prompt = `${id}!`;
		await run(f);
		expect(seen[0]?.id).toBe(`${id}-2`);
	});
});
