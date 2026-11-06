import type { FrontmatterValue, PropertyDefinition } from '../PropertyDefinition';
import type { BaseColumn, CoerceResult, FieldDescriptor, PropertyType } from './PropertyType';

export class MultiSelectPropertyType implements PropertyType {
	readonly id: string = 'multiSelect';
	readonly label: string = 'Multi-select';

	validate(value: unknown, definition: PropertyDefinition): string | null {
		if (!Array.isArray(value)) return 'Expected a list of choices';
		const choices = this.choicesOf(definition);
		for (const item of value as readonly unknown[]) {
			if (typeof item !== 'string' || !choices.includes(item)) {
				return `"${String(item)}" is not an allowed choice`;
			}
		}
		return null;
	}

	coerce(value: unknown, definition: PropertyDefinition): CoerceResult {
		if (value === null || value === undefined) return { ok: true, value: [] };
		let items: readonly unknown[];
		if (Array.isArray(value)) items = value as readonly unknown[];
		else if (typeof value === 'string') items = value.split(',');
		else return { ok: false, reason: 'Cannot convert to a list of choices' };

		const choices = this.choicesOf(definition);
		const result: string[] = [];
		for (const item of items) {
			if (typeof item !== 'string') return { ok: false, reason: 'Choices must be text' };
			const trimmed = item.trim();
			if (trimmed === '') continue;
			const lower = trimmed.toLowerCase();
			const match = choices.find((choice) => choice.toLowerCase() === lower);
			if (match === undefined) return { ok: false, reason: `"${trimmed}" is not an allowed choice` };
			if (!result.includes(match)) result.push(match);
		}
		return { ok: true, value: result };
	}

	defaultValue(definition: PropertyDefinition): FrontmatterValue {
		const fallback = definition.defaultValue;
		if (!Array.isArray(fallback)) return [];
		const choices = this.choicesOf(definition);
		return (fallback as readonly FrontmatterValue[]).filter(
			(item): item is string => typeof item === 'string' && choices.includes(item),
		);
	}

	toBaseColumn(definition: PropertyDefinition): BaseColumn {
		return { key: definition.key, displayName: definition.label };
	}

	fieldDescriptor(definition: PropertyDefinition): FieldDescriptor {
		return { kind: 'multiSelect', choices: this.choicesOf(definition) };
	}

	private choicesOf(definition: PropertyDefinition): readonly string[] {
		return definition.options.choices ?? [];
	}
}
