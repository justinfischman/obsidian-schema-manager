import type { PropertyDefinition, PropertyOptions } from '../../../src/domain/PropertyDefinition';
import { createDefaultPropertyTypes } from '../../../src/domain/properties/defaultPropertyTypes';
import { Schema } from '../../../src/domain/Schema';
import { LogType } from '../../../src/domain/logs/LogType';

export const registry = createDefaultPropertyTypes();

export function field(
	key: string,
	typeId: string,
	options: PropertyOptions = {},
	required = false,
): PropertyDefinition {
	return { id: key, key, label: key, typeId, required, options };
}

export const PEOPLE = field('people', 'entityReference', { targetEntityTypeId: 'person', multiple: true });
export const EVENT = field('event', 'entityReference', { targetEntityTypeId: 'event' });

/** The `expense` type of the pilot: a task line with a number, two links and a checkbox. */
export function expenseType(overrides: { isTask?: boolean; addTag?: boolean; dateKey?: string } = {}): LogType {
	const properties = [
		field('cost', 'number', {}, true),
		PEOPLE,
		EVENT,
		field('paid', 'checkbox'),
		field('on', 'date'),
		field('category', 'select', { choices: ['food', 'gifts'] }),
		field('labels', 'multiSelect', { choices: ['a', 'b', 'c,d'] }),
	];
	return new LogType({
		id: 'expense',
		name: 'Expense',
		isTask: overrides.isTask ?? true,
		addTag: overrides.addTag ?? false,
		dateKey: overrides.dateKey,
		schema: new Schema(1, properties),
	});
}

/** A type with free text in scalar and list form, for escaping tests. */
export function notesType(): LogType {
	return new LogType({
		id: 'note',
		name: 'Note',
		isTask: false,
		addTag: false,
		schema: new Schema(1, [field('text', 'text'), field('items', 'text', { multiple: true })]),
	});
}

export const AARON = '[[People/Aaron|Aaron]]';
export const BIRTHDAY = '[[Events/Birthday|Birthday]]';
export const EXAMPLE_LINE = `- [ ] Bought Aaron's gift [logType:: expense] [cost:: 42] [people:: ${AARON}] [event:: ${BIRTHDAY}]`;
