import { describe, expect, it } from 'vitest';
import { Schema } from '../../src/domain/Schema';
import { LogType } from '../../src/domain/logs/LogType';
import { LogQueryBuilder } from '../../src/services/LogQueryBuilder';
import { LogQueryCopier } from '../../src/services/LogQueryCopier';
import { RecordingNotifier } from '../fakes/RecordingNotifier';
import { expenseType, field, notesType } from '../domain/logs/fixtures';

const builder = new LogQueryBuilder();

describe('LogQueryBuilder', () => {
	it('builds all-lines, sum-by-person and over-amount queries for a typed expense', () => {
		const type = new LogType({
			id: 'expense',
			name: 'Expense',
			isTask: true,
			addTag: false,
			schema: new Schema(1, [field('cost', 'number', {}, true), field('people', 'entityReference', { targetEntityTypeId: 'person', multiple: true })]),
		});
		expect(builder.build(type)).toEqual([
			{
				label: 'All Expense lines',
				query: [
					'TABLE WITHOUT ID L.text AS "Line", L.cost AS "cost", L.people AS "people", file.link AS "Note"',
					'FROM ""',
					'FLATTEN file.lists AS L',
					'WHERE L.logType = "expense"',
				].join('\n'),
			},
			{
				label: 'Expense: Sum by person per month',
				query: [
					'TABLE WITHOUT ID PersonMonth AS "Person and month", sum(rows.L.cost) AS "Total", length(rows) AS "Lines"',
					'FROM ""',
					'FLATTEN file.lists AS L',
					'WHERE L.logType = "expense"',
					'FLATTEN L.people AS Person',
					'FLATTEN dateformat(default(date(L.date), file.day), "yyyy-MM") AS Month',
					'GROUP BY string(Person) + " | " + Month AS PersonMonth',
				].join('\n'),
			},
			{
				label: 'Expense: cost over an amount (edit 100)',
				query: [
					'TABLE WITHOUT ID L.text AS "Line", L.cost AS "cost", file.link AS "Note"',
					'FROM ""',
					'FLATTEN file.lists AS L',
					'WHERE L.logType = "expense"',
					'WHERE L.cost > 100',
					'SORT L.cost DESC',
				].join('\n'),
			},
		]);
	});

	it('uses the type date key for the month', () => {
		const queries = builder.build(expenseType({ dateKey: 'on' }));
		expect(queries[1]?.query).toContain('date(L.on)');
	});

	it('offers only the all-lines query when there is no number or person field', () => {
		expect(builder.build(notesType()).map((q) => q.label)).toEqual(['All Note lines']);
	});

	it('lists instead of summing when a person field exists without a number field', () => {
		const type = new LogType({
			id: 'meet',
			name: 'Meeting',
			isTask: false,
			addTag: false,
			schema: new Schema(1, [field('person', 'entityReference', { targetEntityTypeId: 'person' })]),
		});
		const queries = builder.build(type);
		expect(queries.map((q) => q.label)).toEqual(['All Meeting lines', 'Meeting: List by person per month']);
		expect(queries[1]?.query.startsWith('LIST WITHOUT ID')).toBe(true);
	});

	it('brackets keys that are not plain identifiers', () => {
		const type = new LogType({
			id: 'x',
			name: 'X',
			isTask: false,
			addTag: false,
			schema: new Schema(1, [field('unit-cost', 'number')]),
		});
		expect(builder.build(type)[1]?.query).toContain('WHERE L["unit-cost"] > 100');
	});
});

describe('LogQueryCopier', () => {
	function setup(fail = false) {
		const copied: string[] = [];
		const notifier = new RecordingNotifier();
		const type = expenseType();
		const copier = new LogQueryCopier(
			{ get: (id) => (id === type.id ? type : undefined) },
			builder,
			{
				writeText: async (text) => {
					if (fail) throw new Error('denied');
					copied.push(text);
				},
			},
			notifier,
		);
		return { copier, copied, notifier };
	}

	it('copies every labelled query as dataview blocks', async () => {
		const { copier, copied, notifier } = setup();
		await copier.copy('expense');
		expect(copied).toHaveLength(1);
		expect(copied[0]).toContain('All Expense lines\n```dataview\nTABLE');
		expect(copied[0]?.match(/```dataview/g)).toHaveLength(3);
		expect(notifier.infos).toEqual(['Queries for Expense copied to the clipboard.']);
	});

	it('reports an unknown type and a clipboard failure', async () => {
		const a = setup();
		await a.copier.copy('nope');
		expect(a.notifier.errors).toEqual(['Unknown log type "nope"']);
		const b = setup(true);
		await b.copier.copy('expense');
		expect(b.notifier.errors).toEqual(['Could not copy the queries.']);
	});
});
