import type { FrontmatterValue, PropertyDefinition } from './PropertyDefinition';
import type { PropertyTypeRegistry } from './properties/PropertyTypeRegistry';
import { SchemaDiff, type DiffOperation } from './SchemaDiff';

export interface ValidationError {
	readonly key: string;
	readonly message: string;
}

export interface ValidationResult {
	readonly values: Record<string, FrontmatterValue>;
	readonly errors: ValidationError[];
}

/** Immutable, ordered set of property definitions. */
export class Schema {
	readonly version: number;
	readonly properties: readonly PropertyDefinition[];

	constructor(version: number, properties: readonly PropertyDefinition[]) {
		const ids = new Set<string>();
		const keys = new Set<string>();
		for (const p of properties) {
			if (ids.has(p.id)) throw new Error(`Duplicate property id "${p.id}"`);
			if (keys.has(p.key)) throw new Error(`Duplicate property key "${p.key}"`);
			ids.add(p.id);
			keys.add(p.key);
		}
		this.version = version;
		this.properties = Object.freeze([...properties]);
		Object.freeze(this);
	}

	validate(frontmatter: Record<string, unknown>, registry: PropertyTypeRegistry): ValidationResult {
		const values: Record<string, FrontmatterValue> = {};
		const errors: ValidationError[] = [];
		for (const def of this.properties) {
			const type = registry.get(def.typeId);
			let value: FrontmatterValue;
			if (!(def.key in frontmatter) || frontmatter[def.key] === undefined) {
				value = type.defaultValue(def);
			} else {
				const original = frontmatter[def.key];
				const result = type.coerce(original, def);
				if (!result.ok) {
					values[def.key] = original as FrontmatterValue;
					errors.push({ key: def.key, message: result.reason });
					continue;
				}
				value = result.value;
			}
			values[def.key] = value;
			if (def.required && isEmpty(value)) {
				errors.push({ key: def.key, message: `${def.label} is required` });
			}
		}
		return { values, errors };
	}

	diff(newer: Schema): SchemaDiff {
		const oldById = indexById(this.properties);
		const newById = indexById(newer.properties);
		const removes: DiffOperation[] = [];
		const adds: DiffOperation[] = [];
		const renames: DiffOperation[] = [];
		const retypes: DiffOperation[] = [];
		const defaults: DiffOperation[] = [];

		for (const old of this.properties) {
			if (!newById.has(old.id)) removes.push({ kind: 'remove', property: old });
		}
		for (const next of newer.properties) {
			const old = oldById.get(next.id);
			if (!old) {
				adds.push({ kind: 'add', property: next });
				continue;
			}
			if (old.key !== next.key) {
				renames.push({ kind: 'rename', propertyId: next.id, fromKey: old.key, toKey: next.key });
			}
			if (old.typeId !== next.typeId) {
				retypes.push({
					kind: 'retype',
					propertyId: next.id,
					key: next.key,
					fromTypeId: old.typeId,
					toTypeId: next.typeId,
				});
			}
			if (!deepEqual(old.defaultValue, next.defaultValue)) {
				defaults.push({
					kind: 'defaultChange',
					propertyId: next.id,
					key: next.key,
					from: old.defaultValue,
					to: next.defaultValue,
				});
			}
		}
		return new SchemaDiff([
			...removes,
			...adds,
			...renames,
			...retypes,
			...defaults,
			...this.reorders(newer, newById),
		]);
	}

	/** Common ids outside the longest run that kept its relative order are reported as moved. */
	private reorders(newer: Schema, newById: ReadonlyMap<string, PropertyDefinition>): DiffOperation[] {
		const newIndex = new Map(newer.properties.map((p, i) => [p.id, i] as const));
		const common = this.properties
			.map((p, oldIdx) => ({ id: p.id, oldIdx, newIdx: newIndex.get(p.id) }))
			.filter((e): e is { id: string; oldIdx: number; newIdx: number } => newById.has(e.id) && e.newIdx !== undefined);
		const stable = longestIncreasingIds(common.map((e) => ({ id: e.id, pos: e.newIdx })));
		return common
			.filter((e) => !stable.has(e.id))
			.map((e) => ({ kind: 'reorder', propertyId: e.id, fromIndex: e.oldIdx, toIndex: e.newIdx }));
	}
}

function indexById(props: readonly PropertyDefinition[]): Map<string, PropertyDefinition> {
	return new Map(props.map((p) => [p.id, p] as const));
}

function isEmpty(value: FrontmatterValue): boolean {
	return value === null || value === '' || (Array.isArray(value) && value.length === 0);
}

/** Ids of one longest strictly increasing subsequence of positions. */
function longestIncreasingIds(items: readonly { id: string; pos: number }[]): Set<string> {
	const len = new Array<number>(items.length).fill(1);
	const prev = new Array<number>(items.length).fill(-1);
	let best = -1;
	for (let i = 0; i < items.length; i++) {
		const pos = items[i]?.pos ?? 0;
		for (let j = 0; j < i; j++) {
			if ((items[j]?.pos ?? 0) < pos && (len[j] ?? 1) + 1 > (len[i] ?? 1)) {
				len[i] = (len[j] ?? 1) + 1;
				prev[i] = j;
			}
		}
		if (best === -1 || (len[i] ?? 1) > (len[best] ?? 1)) best = i;
	}
	const result = new Set<string>();
	for (let i = best; i !== -1; i = prev[i] ?? -1) result.add(items[i]?.id ?? '');
	return result;
}

function deepEqual(a: FrontmatterValue | undefined, b: FrontmatterValue | undefined): boolean {
	if (a === b) return true;
	if (Array.isArray(a) && Array.isArray(b)) {
		const left = a as readonly FrontmatterValue[];
		const right = b as readonly FrontmatterValue[];
		return left.length === right.length && left.every((v, i) => deepEqual(v, right[i]));
	}
	return false;
}
