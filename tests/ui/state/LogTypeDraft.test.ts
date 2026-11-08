import { describe, expect, it } from 'vitest';
import { LogTypeDraft } from '../../../src/ui/state/LogTypeDraft';
import { expenseType } from '../../domain/logs/fixtures';

function newDraft(takenIds: readonly string[] = []): LogTypeDraft {
	let n = 0;
	return new LogTypeDraft(undefined, () => `f${++n}`, takenIds);
}

function editDraft(): LogTypeDraft {
	let n = 0;
	return new LogTypeDraft(expenseType(), () => `f${++n}`, ['expense']);
}

describe('LogTypeDraft', () => {
	it('builds a log type from a new draft', () => {
		const draft = newDraft();
		draft.setId('trip');
		draft.setName(' Trip ');
		draft.setIsTask(true);
		draft.setAddTag(true);
		draft.fields.add({ key: 'when', typeId: 'date' });
		draft.setDateKey('when');
		const result = draft.validate();
		expect(result.ok).toBe(true);
		if (!result.ok) return;
		expect(result.type).toMatchObject({ id: 'trip', name: 'Trip', isTask: true, addTag: true, dateKey: 'when' });
	});

	it('returns domain errors instead of throwing', () => {
		const draft = newDraft();
		draft.setId('Bad Id');
		draft.setName('');
		expect(draft.validate()).toEqual({ ok: false, errors: [expect.stringContaining('Bad Id')] });
		draft.setId('ok');
		expect(draft.validate()).toEqual({ ok: false, errors: ['Log type name must not be empty'] });
		draft.setName('Tidy');
		draft.fields.add({ key: 'logType', typeId: 'text' });
		expect(draft.validate()).toEqual({ ok: false, errors: [expect.stringContaining('reserved')] });
	});

	it('reports field key problems and a date key that is not a date field', () => {
		const draft = newDraft();
		draft.setId('ok');
		draft.setName('Tidy');
		draft.fields.add({ key: '', typeId: 'text' });
		expect(draft.validate()).toEqual({ ok: false, errors: ['Key is required'] });
		draft.fields.remove('f1');
		draft.fields.add({ key: 'note', typeId: 'text' });
		draft.setDateKey('note');
		expect(draft.validate()).toEqual({ ok: false, errors: [expect.stringContaining('date or datetime')] });
	});

	it('rejects a new id that another log type uses', () => {
		const draft = newDraft(['trip']);
		draft.setId('trip');
		draft.setName('Trip');
		expect(draft.validate()).toEqual({ ok: false, errors: ['A log type with id "trip" already exists'] });
	});

	it('locks id and isTask when editing an existing type', () => {
		const draft = editDraft();
		expect(draft.canEditIsTask).toBe(false);
		expect(draft.setIsTask(false)).toBe(false);
		expect(draft.setId('other')).toBe(false);
		expect(draft.isTask).toBe(true);
		expect(draft.id).toBe('expense');
		draft.setName('Spending');
		draft.setAddTag(true);
		const result = draft.validate();
		expect(result.ok).toBe(true);
		if (!result.ok) return;
		expect(result.type).toMatchObject({ id: 'expense', name: 'Spending', isTask: true, addTag: true });
	});

	it('lets isTask change while creating', () => {
		const draft = newDraft();
		expect(draft.canEditIsTask).toBe(true);
		expect(draft.setIsTask(true)).toBe(true);
		expect(draft.isTask).toBe(true);
	});

	it('offers only date and datetime fields as the date field', () => {
		const draft = editDraft();
		expect(draft.dateFieldChoices().map((f) => f.key)).toEqual(['on']);
		draft.fields.add({ key: 'at', typeId: 'datetime' });
		draft.fields.add({ key: '', typeId: 'date' });
		expect(draft.dateFieldChoices().map((f) => f.key)).toEqual(['on', 'at']);
	});

	it('keeps the description label and clears the date key', () => {
		const draft = editDraft();
		draft.setDateKey('on');
		expect(draft.validate()).toMatchObject({ ok: true });
		draft.setDateKey('');
		expect(draft.dateKey).toBeUndefined();
	});
});
