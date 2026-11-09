import { describe, expect, it } from 'vitest';
import { LogLineFormatter } from '../../../src/domain/logs/LogLineFormatter';
import { LogLineFormState } from '../../../src/ui/state/LogLineFormState';
import { AARON, expenseType, notesType, registry } from '../../domain/logs/fixtures';

describe('LogLineFormState', () => {
	it('builds exactly the formatter output for the same inputs', () => {
		const type = expenseType();
		const form = new LogLineFormState(type, registry, { noteDate: '2026-03-04' });
		form.setDescription("Bought Aaron's gift");
		form.setValue('cost', '42');
		form.setValue('people', AARON);
		const result = form.submit();
		const expected = new LogLineFormatter(registry).format(type, {
			description: "Bought Aaron's gift",
			values: { cost: 42, people: AARON, paid: false },
			noteDate: '2026-03-04',
			checked: false,
		});
		expect(expected.ok).toBe(true);
		expect(result).toEqual(expected);
	});

	it('writes a checked task and the fallback date', () => {
		const form = new LogLineFormState(expenseType(), registry, { defaultDate: '2026-05-06' });
		form.setDescription('Lunch');
		form.setValue('cost', 9);
		form.setChecked(true);
		const result = form.submit();
		expect(result).toEqual({
			ok: true,
			line: '- [x] Lunch [logType:: expense] [date:: 2026-05-06] [cost:: 9]',
		});
	});

	it('asks for a date only when neither the type nor the note supplies one', () => {
		expect(new LogLineFormState(expenseType(), registry).head().date).toBe('');
		expect(new LogLineFormState(expenseType(), registry, { noteDate: '2026-01-01' }).head().date).toBeUndefined();
		expect(new LogLineFormState(expenseType({ dateKey: 'on' }), registry).head().date).toBeUndefined();
	});

	it('shows the checkbox for task types only', () => {
		expect(new LogLineFormState(expenseType(), registry).head().checked).toBe(false);
		expect(new LogLineFormState(notesType(), registry).head().checked).toBeUndefined();
	});

	it('reports a missing description and a missing required field', () => {
		const form = new LogLineFormState(expenseType(), registry);
		const result = form.submit();
		expect(result.ok).toBe(false);
		expect(form.error('description')).toBe('Description is required');
		expect(form.error('cost')).toBe('cost is required');
		expect(form.fields().find((f) => f.key === 'cost')?.error).toBe('cost is required');
		expect(form.headErrors()).toEqual(['Description is required']);
	});

	it('rejects a malformed date with the formatter message and clears errors as the user edits', () => {
		const form = new LogLineFormState(expenseType(), registry);
		form.setDescription('x');
		form.setValue('cost', 1);
		form.setDate('2026-13-45');
		expect(form.submit().ok).toBe(false);
		expect(form.error('date')).toContain('is not a date');
		form.setDate('2026-01-02');
		expect(form.submit().ok).toBe(true);
		expect(form.headErrors()).toEqual([]);
	});

	it('rejects a description the parser would not read back', () => {
		const form = new LogLineFormState(notesType(), registry);
		form.setDescription('see [a:: b]');
		expect(form.submit().ok).toBe(false);
		expect(form.error('description')).toContain('cannot contain');
	});
});

describe('LogLineFormState list input', () => {
	it('passes list input to the formatter as an array', () => {
		const form = new LogLineFormState(notesType(), registry, { noteDate: '2026-03-04' });
		form.setDescription('Shopping');
		form.setValue('items', ['milk', 'eggs']);
		const result = form.submit();
		expect(result.ok).toBe(true);
		expect(result.ok && result.line).toContain('[items:: milk, eggs]');
		expect(form.fields().find((f) => f.key === 'items')?.multiple).toBe(true);
	});
});
