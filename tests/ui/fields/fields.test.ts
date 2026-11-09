import { describe, expect, it } from 'vitest';
import { EntityRef } from '../../../src/domain/EntityRef';
import { FieldRendererRegistry } from '../../../src/ui/fields/FieldRendererRegistry';
import type { FieldKind, FieldRenderContext, FieldRenderer } from '../../../src/ui/fields/FieldRenderer';
import { splitListInput, supportsMultipleValues } from '../../../src/ui/fields/listKinds';
import type { FormField } from '../../../src/ui/state/FormState';
import { buildReferenceOptions } from '../../../src/ui/fields/ReferenceOptions';

const ada = new EntityRef('person', 'People/Ada.md', 'Ada');

describe('buildReferenceOptions', () => {
	it('maps entities to wikilink options', () => {
		expect(buildReferenceOptions([ada], null)).toEqual([{ value: '[[People/Ada|Ada]]', label: 'Ada' }]);
	});
	it('keeps a current value that is not in the list', () => {
		expect(buildReferenceOptions([ada], '[[Gone]]')).toEqual([
			{ value: '[[People/Ada|Ada]]', label: 'Ada' },
			{ value: '[[Gone]]', label: '[[Gone]]' },
		]);
	});
	it('does not duplicate a current value that is listed', () => {
		expect(buildReferenceOptions([ada], '[[People/Ada|Ada]]')).toHaveLength(1);
	});
});

describe('FieldRendererRegistry', () => {
	const text: FieldRenderer = { kind: 'text', render: () => undefined };
	it('returns registered renderers and rejects duplicates and unknown kinds', () => {
		const registry = new FieldRendererRegistry([text]);
		expect(registry.get('text')).toBe(text);
		expect(() => registry.register(text)).toThrow('already registered');
		expect(() => registry.get('number')).toThrow('No field renderer');
	});
});

describe('list input', () => {
	it('splits and trims comma-separated text', () => {
		expect(splitListInput(' a, b ,, c ')).toEqual(['a', 'b', 'c']);
		expect(splitListInput('')).toEqual([]);
	});

	it('offers the list option except for multi-select, toggle and textarea', () => {
		expect(supportsMultipleValues('text')).toBe(true);
		expect(supportsMultipleValues('entityReference')).toBe(true);
		expect(supportsMultipleValues('multiSelect')).toBe(false);
		expect(supportsMultipleValues('toggle')).toBe(false);
		expect(supportsMultipleValues('textarea')).toBe(false);
	});
});

describe('FieldRendererRegistry list routing', () => {
	const field = (kind: FieldKind, multiple: boolean): FormField => ({
		key: 'k',
		label: 'K',
		required: false,
		descriptor: { kind },
		multiple,
		raw: null,
		error: null,
	});
	const context = (f: FormField): FieldRenderContext => ({
		field: f,
		container: {} as HTMLElement,
		onChange: () => undefined,
	});

	it('uses render for single values, renderMultiple when present, else the fallback', () => {
		const calls: string[] = [];
		const plain: FieldRenderer = { kind: 'text', render: () => calls.push('text') };
		const ref: FieldRenderer = {
			kind: 'entityReference',
			render: () => calls.push('ref'),
			renderMultiple: () => calls.push('refList'),
		};
		const fallback: FieldRenderer = { kind: 'text', render: () => calls.push('fallback') };
		const registry = new FieldRendererRegistry([plain, ref], fallback);
		registry.render(context(field('text', false)));
		registry.render(context(field('text', true)));
		registry.render(context(field('entityReference', false)));
		registry.render(context(field('entityReference', true)));
		expect(calls).toEqual(['text', 'fallback', 'ref', 'refList']);
	});
});
