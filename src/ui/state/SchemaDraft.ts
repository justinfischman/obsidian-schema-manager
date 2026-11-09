import type { FrontmatterValue, PropertyDefinition, PropertyOptions } from '../../domain/PropertyDefinition';
import { Schema } from '../../domain/Schema';
import type { SchemaDiff } from '../../domain/SchemaDiff';
import { propertyKeyProblem } from '../../services/safePaths';

/** Frontmatter key the plugin itself writes; a property may not shadow it. */
const RESERVED_PLUGIN_KEY = 'entityType';

export interface DraftProblem {
	readonly propertyId: string;
	readonly message: string;
}

export interface NewPropertyInit {
	readonly key: string;
	readonly label?: string;
	readonly typeId: string;
	readonly required?: boolean;
	readonly defaultValue?: FrontmatterValue;
	readonly options?: PropertyOptions;
}

/** What is wrong with a non-empty key, or undefined when the key is acceptable. */
export type KeyRule = (key: string) => string | undefined;

/** Keys that can be written to frontmatter and are not the plugin's own. */
export const frontmatterKeyRule: KeyRule = (key) => {
	const unsafe = propertyKeyProblem(key);
	if (unsafe !== null) return unsafe;
	return key === RESERVED_PLUGIN_KEY ? `key "${key}" is reserved` : undefined;
};

/** Editable copy of a schema. Existing properties keep their ids so the diff sees renames, not remove plus add. */
export class SchemaDraft {
	private items: PropertyDefinition[];

	/**
	 * `newId` supplies ids for added properties and must never repeat. `keyProblem` judges each non-empty
	 * key; empty and duplicate keys are always reported.
	 */
	constructor(
		private readonly original: Schema,
		private readonly newId: () => string,
		private readonly keyProblem: KeyRule = frontmatterKeyRule,
	) {
		this.items = [...original.properties];
	}

	properties(): readonly PropertyDefinition[] {
		return [...this.items];
	}

	/** Appends a property and returns its stable id. */
	add(init: NewPropertyInit): string {
		const id = this.newId();
		if (this.items.some((p) => p.id === id)) throw new Error(`Duplicate property id "${id}"`);
		this.items.push({
			id,
			key: init.key,
			label: init.label ?? init.key,
			typeId: init.typeId,
			required: init.required ?? false,
			defaultValue: init.defaultValue,
			options: init.options ?? {},
		});
		return id;
	}

	remove(id: string): void {
		this.find(id);
		this.items = this.items.filter((p) => p.id !== id);
	}

	/** Changes the frontmatter key; the label is left alone. */
	rename(id: string, key: string): void {
		this.update(id, { key });
	}

	setLabel(id: string, label: string): void {
		this.update(id, { label });
	}

	setRequired(id: string, required: boolean): void {
		this.update(id, { required });
	}

	setOptions(id: string, options: PropertyOptions): void {
		this.update(id, { options });
	}

	/** Turns list values on or off; the key is removed when off so the stored options stay clean. */
	setMultiple(id: string, multiple: boolean): void {
		const options: { -readonly [K in keyof PropertyOptions]: PropertyOptions[K] } = { ...this.find(id).options };
		if (multiple) options.multiple = true;
		else delete options.multiple;
		this.update(id, { options });
	}

	/** Changes the property type. The default and options belong to the old type, so they are reset. */
	retype(id: string, typeId: string, options: PropertyOptions = {}): void {
		if (this.find(id).typeId === typeId) return;
		this.update(id, { typeId, options, defaultValue: undefined });
	}

	setDefault(id: string, defaultValue: FrontmatterValue | undefined): void {
		this.update(id, { defaultValue });
	}

	moveUp(id: string): boolean {
		return this.move(id, -1);
	}

	moveDown(id: string): boolean {
		return this.move(id, 1);
	}

	/** Empty, unsafe, reserved and duplicate keys, in property order. */
	problems(): readonly DraftProblem[] {
		const found: DraftProblem[] = [];
		const seen = new Map<string, string>();
		for (const p of this.items) {
			const key = p.key.trim();
			if (key === '') {
				found.push({ propertyId: p.id, message: 'Key is required' });
				continue;
			}
			const unsafe = this.keyProblem(p.key);
			if (unsafe !== undefined) found.push({ propertyId: p.id, message: unsafe });
			if (seen.has(p.key)) found.push({ propertyId: p.id, message: `key "${p.key}" is used more than once` });
			else seen.set(p.key, p.id);
		}
		return found;
	}

	isValid(): boolean {
		return this.problems().length === 0;
	}

	/** True when the draft differs from the original in any way the diff can see. */
	isDirty(): boolean {
		return this.isValid() ? !this.diff().isEmpty() : true;
	}

	/** Builds the edited schema, keeping the original version number. Throws while problems remain. */
	toSchema(): Schema {
		const first = this.problems()[0];
		if (first) throw new Error(first.message);
		return new Schema(this.original.version, this.items);
	}

	diff(): SchemaDiff {
		return this.original.diff(this.toSchema());
	}

	private find(id: string): PropertyDefinition {
		const found = this.items.find((p) => p.id === id);
		if (!found) throw new Error(`Unknown property id "${id}"`);
		return found;
	}

	private update(id: string, patch: Partial<PropertyDefinition>): void {
		const current = this.find(id);
		this.items = this.items.map((p) => (p === current ? { ...p, ...patch } : p));
	}

	private move(id: string, delta: -1 | 1): boolean {
		const from = this.items.findIndex((p) => p.id === id);
		if (from === -1) throw new Error(`Unknown property id "${id}"`);
		const to = from + delta;
		if (to < 0 || to >= this.items.length) return false;
		const next = [...this.items];
		const [moved] = next.splice(from, 1);
		if (moved) next.splice(to, 0, moved);
		this.items = next;
		return true;
	}
}
