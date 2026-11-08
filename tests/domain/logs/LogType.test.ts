import { describe, expect, it } from 'vitest';
import { LogType, type LogTypeInit } from '../../../src/domain/logs/LogType';
import { Schema } from '../../../src/domain/Schema';
import { expenseType, field } from './fixtures';

function make(overrides: Partial<LogTypeInit> = {}, fields = [field('cost', 'number')]): LogType {
	return new LogType({ id: 'expense', name: 'Expense', isTask: true, addTag: false, schema: new Schema(1, fields), ...overrides });
}

describe('LogType', () => {
	it('is frozen and exposes prefix and tag', () => {
		const type = expenseType({ addTag: true });
		expect(Object.isFrozen(type)).toBe(true);
		expect(type.prefix()).toBe('- [ ] ');
		expect(type.prefix(true)).toBe('- [x] ');
		expect(expenseType({ isTask: false }).prefix(true)).toBe('- ');
		expect(type.tag).toBe('#expense');
		expect(expenseType().tag).toBe('');
		expect(type.descriptionLabel).toBe('Description');
		expect(make({ descriptionLabel: 'What' }).descriptionLabel).toBe('What');
		expect(type.field('cost')?.typeId).toBe('number');
		expect(type.field('zzz')).toBeUndefined();
	});

	it('rejects bad ids and blank names', () => {
		for (const id of ['', 'Expense', '1x', 'a b', 'a:b', 'a]']) expect(() => make({ id })).toThrow();
		expect(() => make({ name: '  ' })).toThrow('name');
	});

	it('rejects reserved and unsafe field keys', () => {
		expect(() => make({}, [field('logType', 'text')])).toThrow('reserved');
		expect(() => make({}, [field('LOGTYPE', 'text')])).toThrow('reserved');
		expect(() => make({}, [field('date', 'date')])).toThrow('reserved');
		for (const key of ['a b', 'a:b', 'a]', '']) expect(() => make({}, [field(key, 'text')])).toThrow();
	});

	it('requires entity references to carry a target', () => {
		expect(() => make({}, [field('who', 'entityReference')])).toThrow('target');
		expect(() => make({}, [field('who', 'entityReference', { targetEntityTypeId: ' ' })])).toThrow('target');
		expect(() => make({}, [field('who', 'entityReference', { targetEntityTypeId: 'person' })])).not.toThrow();
	});

	it('requires dateKey to name a date or datetime field', () => {
		const fields = [field('on', 'date'), field('at', 'datetime'), field('cost', 'number')];
		expect(make({ dateKey: 'on' }, fields).dateKey).toBe('on');
		expect(make({ dateKey: 'at' }, fields).dateKey).toBe('at');
		expect(() => make({ dateKey: 'cost' }, fields)).toThrow('date or datetime');
		expect(() => make({ dateKey: 'missing' }, fields)).toThrow('not a field');
	});
});
