/** A value as stored in note frontmatter. */
export type FrontmatterValue =
	| string
	| number
	| boolean
	| null
	| readonly FrontmatterValue[];

export interface PropertyOptions {
	/** Allowed values for select and multi-select. */
	readonly choices?: readonly string[];
	/** Entity type id an entity reference points to. */
	readonly targetEntityTypeId?: string;
	/** When true the property holds a list; each item is coerced individually (log lines render `a, b`). */
	readonly multiple?: boolean;
}

/** One property of a schema. The id is stable; the key is what appears in frontmatter. */
export interface PropertyDefinition {
	readonly id: string;
	readonly key: string;
	readonly label: string;
	readonly typeId: string;
	readonly required: boolean;
	readonly defaultValue?: FrontmatterValue;
	readonly options: PropertyOptions;
}
