import type { FrontmatterValue } from '../domain/PropertyDefinition';

export type Frontmatter = Record<string, FrontmatterValue>;

/** Reads and edits a note's frontmatter without touching its body. */
export interface FrontmatterEditor {
	read(path: string): Promise<Frontmatter>;
	/** Applies `mutate` to the note's frontmatter in place and saves it. */
	update(path: string, mutate: (frontmatter: Frontmatter) => void): Promise<void>;
}
