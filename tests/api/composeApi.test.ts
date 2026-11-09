import { beforeEach, describe, expect, it } from 'vitest';
import { composeApi, type ApiComposition } from '../../src/composeApi';
import { EntityRef } from '../../src/domain/EntityRef';
import { EntityType } from '../../src/domain/EntityType';
import { Schema } from '../../src/domain/Schema';
import { EventBus } from '../../src/services/EventBus';
import { SchemaRegistry } from '../../src/services/SchemaRegistry';
import { SettingsStore } from '../../src/services/SettingsStore';
import type { EntityPickerDialog, EntityPickerOptions, PickerResult } from '../../src/ui/contracts';
import { FakeLineWriter, expenseTypes } from './LogApiFixture';
import { registry } from '../domain/logs/fixtures';
import { RecordingNotifier } from '../fakes/RecordingNotifier';

class FakePicker implements EntityPickerDialog {
	readonly calls: EntityPickerOptions[] = [];
	result: PickerResult | undefined;

	async pick(options: EntityPickerOptions): Promise<PickerResult | undefined> {
		this.calls.push(options);
		return this.result;
	}
}

describe('composeApi', () => {
	let settings: SettingsStore;
	let notifier: RecordingNotifier;
	let picker: FakePicker;
	let created: string[];
	let opened: string[];
	let edited: string[];
	let prompts: string[];
	let answer: boolean;
	let composition: ApiComposition;
	let writer: FakeLineWriter;

	beforeEach(() => {
		settings = new SettingsStore({}, async () => undefined);
		notifier = new RecordingNotifier();
		picker = new FakePicker();
		created = [];
		opened = [];
		edited = [];
		prompts = [];
		answer = true;
		const schemas = new SchemaRegistry(new EventBus());
		schemas.load([new EntityType({ id: 'person', name: 'Person', folder: 'People', schema: new Schema(1, []) })]);
		writer = new FakeLineWriter();
		writer.notes.set('Daily/2026-01-01.md', []);
		composition = composeApi({
			logTypes: expenseTypes(),
			propertyTypes: registry,
			lineWriter: writer,
			activeFilePath: () => undefined,
			picker,
			schemas,
			templates: { renderFrom: async () => '' },
			mentions: { resolve: async () => [] },
			settings: () => settings.get(),
			notifier,
			confirm: async (message) => {
				prompts.push(message);
				return answer;
			},
			openFile: async (path) => {
				opened.push(path);
			},
			editSchema: async (id) => {
				edited.push(id);
			},
			repository: {
				create: async (typeId, name) => {
					created.push(`${typeId}:${name}`);
					return new EntityRef(typeId, `People/${name}.md`, name);
				},
				findExact: async () => undefined,
			},
		});
	});

	const create = (name: string): Promise<void> =>
		composition.uri.handle({ op: 'create', type: 'person', name });

	it('rejects creation and writes nothing while mutations are disabled (the default)', async () => {
		await create('Ann');
		expect(created).toEqual([]);
		expect(prompts).toEqual([]);
		expect(notifier.errors).toHaveLength(1);
	});

	it('writes after the user accepts the prompt and writes nothing when declined', async () => {
		await settings.update({ allowUriMutations: true });
		answer = false;
		await create('Ann');
		expect(prompts).toHaveLength(1);
		expect(created).toEqual([]);
		answer = true;
		await create('Bob');
		expect(created).toEqual(['person:Bob']);
		expect(opened).toEqual(['People/Bob.md']);
	});

	it('writes without a prompt when confirmation is off', async () => {
		await settings.update({ allowUriMutations: true, confirmUriMutations: false });
		await create('Ann');
		expect(prompts).toEqual([]);
		expect(created).toEqual(['person:Ann']);
	});

	it('applies a permission change at runtime without rebuilding', async () => {
		await settings.update({ allowUriMutations: true, confirmUriMutations: false });
		await create('A');
		await settings.update({ allowUriMutations: false });
		await create('B');
		await settings.update({ allowUriMutations: true });
		await create('C');
		expect(created).toEqual(['person:A', 'person:C']);
	});

	it('exposes the API for other plugins and does not create through pickEntities', async () => {
		picker.result = { kind: 'selection', refs: [new EntityRef('person', 'People/Ann.md', 'Ann')] };
		const ref = await composition.api.pickEntities('person');
		expect(ref?.path).toBe('People/Ann.md');
		expect(picker.calls[0]?.types).toEqual([{ id: 'person', name: 'Person' }]);
		expect(picker.calls[0]?.allowCreate).toBe(false);
		picker.result = undefined;
		expect(await composition.api.pickEntities('person')).toBeUndefined();
		expect(created).toEqual([]);
	});

	it('opens the schema editor for a known type and reports an unknown one', async () => {
		await composition.uri.handle({ op: 'schema', type: 'person' });
		await composition.uri.handle({ op: 'schema', type: 'ghost' });
		expect(edited).toEqual(['person']);
		expect(notifier.errors).toEqual(['Unknown entity type "ghost"']);
	});

	describe('log op', () => {
		const log = (extra: Record<string, string> = {}): Promise<void> =>
			composition.uri.handle({ op: 'log', type: 'expense', text: 'Lunch', cost: '9', note: 'Daily/2026-01-01.md', ...extra });
		const LINE = '- [ ] Lunch [logType:: expense] [cost:: 9]';

		it('writes nothing while mutations are disabled', async () => {
			await log();
			expect(writer.notes.get('Daily/2026-01-01.md')).toEqual([]);
			expect(notifier.errors).toHaveLength(1);
		});

		it('asks first when confirmation is on, and writes nothing when declined', async () => {
			await settings.update({ allowUriMutations: true });
			answer = false;
			await log();
			expect(prompts).toHaveLength(1);
			expect(writer.notes.get('Daily/2026-01-01.md')).toEqual([]);
		});

		it('appends the line once allowed and confirmed', async () => {
			await settings.update({ allowUriMutations: true });
			await log({ note: 'Daily/2026-01-01.md' });
			expect(writer.notes.get('Daily/2026-01-01.md')).toEqual([LINE]);
		});

		it('reports a missing note and creates nothing', async () => {
			await settings.update({ allowUriMutations: true, confirmUriMutations: false });
			await log({ note: 'Daily/2030-01-01.md' });
			expect([...writer.notes.keys()]).toEqual(['Daily/2026-01-01.md']);
			expect(notifier.errors[0]).toContain('does not exist');
		});

		it('rejects a non-note or hidden-folder path and writes nothing', async () => {
			await settings.update({ allowUriMutations: true, confirmUriMutations: false });
			const paths = ['.obsidian/plugins/x/data.json', '.schema-manager/log.md', 'Daily/../x.md', 'Daily/2026-01-01.json'];
			for (const note of paths) {
				writer.notes.set(note, []);
				await log({ note });
				expect(writer.notes.get(note)).toEqual([]);
			}
			expect(writer.notes.get('Daily/2026-01-01.md')).toEqual([]);
			expect(notifier.errors).toHaveLength(paths.length);
		});

		it('reports an unknown field or type and writes nothing', async () => {
			await settings.update({ allowUriMutations: true, confirmUriMutations: false });
			await log({ bogus: '1' });
			await log({ type: 'ghost' });
			expect(writer.notes.get('Daily/2026-01-01.md')).toEqual([]);
			expect(notifier.errors).toHaveLength(2);
		});
	});
});
