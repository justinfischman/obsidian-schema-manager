import { describe, expect, it } from 'vitest';
import { ApiError } from '../../src/api/ApiError';
import { LogLineApi } from '../../src/api/LogLineApi';
import { AARON, BIRTHDAY } from '../domain/logs/fixtures';
import { FakeLineWriter, logLineDeps } from './LogApiFixture';

const DAILY = 'Daily/2026-01-01.md';
const input = { description: "Bought Aaron's gift", values: { cost: 42, people: [AARON], event: BIRTHDAY } };
const LINE = `- [ ] Bought Aaron's gift [logType:: expense] [cost:: 42] [people:: ${AARON}] [event:: ${BIRTHDAY}]`;

function setup(active?: string): { api: LogLineApi; writer: FakeLineWriter } {
	const writer = new FakeLineWriter();
	writer.notes.set(DAILY, []);
	return { api: new LogLineApi(logLineDeps(writer, active)), writer };
}

describe('LogLineApi', () => {
	it('lists the log types', () => {
		expect(setup().api.list().map((t) => t.id)).toEqual(['expense']);
	});

	it('formats the same line as the form and writes nothing', () => {
		const { api, writer } = setup(DAILY);
		expect(api.format('expense', input)).toBe(LINE);
		expect(writer.inserted).toEqual([]);
		expect([...writer.notes.get(DAILY) ?? []]).toEqual([]);
	});

	it('adds a [date::] segment only when the note name gives no date', () => {
		const { api } = setup();
		expect(api.format('expense', { ...input, date: '2026-02-03' })).toContain('[date:: 2026-02-03]');
		expect(api.format('expense', { ...input, date: '2026-02-03' }, DAILY)).not.toContain('[date::');
	});

	it.each(['Daily/2026-01-01.json', '.obsidian/2026-01-01.md', '.schema-manager/log.md', 'Daily/.hidden/a.md', '../x.md', 'Daily/../x.md', 'Daily/2026-01-01'])(
		'rejects note path %s and writes nothing',
		async (path) => {
			const { api, writer } = setup();
			writer.notes.set(path, []);
			await expect(api.append('expense', input, path)).rejects.toBeInstanceOf(ApiError);
			expect(writer.notes.get(path)).toEqual([]);
			expect(writer.notes.get(DAILY)).toEqual([]);
			expect(writer.inserted).toEqual([]);
		},
	);

	it('appends to an existing note', async () => {
		const { api, writer } = setup();
		expect(await api.append('expense', input, DAILY)).toBe(LINE);
		expect(writer.notes.get(DAILY)).toEqual([LINE]);
	});

	it('never creates a missing note', async () => {
		const { api, writer } = setup();
		await expect(api.append('expense', input, 'Daily/2026-02-02.md')).rejects.toThrow('does not exist');
		expect([...writer.notes.keys()]).toEqual([DAILY]);
	});

	it('writes at the cursor without a path, and errors when no editor is active', async () => {
		const { api, writer } = setup();
		await api.append('expense', input);
		expect(writer.inserted).toEqual([LINE]);
		writer.hasEditor = false;
		await expect(api.append('expense', input)).rejects.toThrow('no active editor');
	});

	it('throws ApiError for an unknown type and for invalid values, without writing', async () => {
		const { api, writer } = setup();
		await expect(api.append('ghost', input, DAILY)).rejects.toBeInstanceOf(ApiError);
		await expect(api.append('expense', { description: 'x', values: {} }, DAILY)).rejects.toThrow('cost is required');
		await expect(api.append('expense', { description: 'x', values: { cost: 1, nope: 2 } }, DAILY)).rejects.toThrow('Unknown field');
		expect(writer.notes.get(DAILY)).toEqual([]);
	});

	it('splits list fields from text on unescaped commas only', () => {
		const { api } = setup();
		expect(api.valuesFromText('expense', { cost: '4,2', labels: 'a,c\\,d' })).toEqual({ cost: '4,2', labels: ['a', 'c,d'] });
	});
});
