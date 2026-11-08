import { neutralizeLinkText } from './linkText';

/** Immutable reference to one entity note. */
export class EntityRef {
	readonly entityTypeId: string;
	readonly path: string;
	readonly name: string;

	constructor(entityTypeId: string, path: string, name: string) {
		this.entityTypeId = entityTypeId;
		this.path = path;
		this.name = name;
		Object.freeze(this);
	}

	equals(other: EntityRef): boolean {
		return (
			this.entityTypeId === other.entityTypeId &&
			this.path === other.path &&
			this.name === other.name
		);
	}

	/** Always `[[<vault path without .md>|<label>]]`, so the exact file is targeted. */
	toWikiLink(label: string = this.name): string {
		const target = neutralizeLinkText(this.path.replace(/\.md$/i, ''));
		return `[[${target}|${neutralizeLinkText(label)}]]`;
	}
}
