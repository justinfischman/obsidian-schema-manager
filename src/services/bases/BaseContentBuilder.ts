import type { EntityType } from '../../domain/EntityType';

const PLAIN_KEY = /^[A-Za-z0-9_.]+$/;
const IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]*$/;

/**
 * Builds the text of a `.base` file (format: docs/decisions/0002-base-format.md).
 * Output is deterministic. The view `sort:` key is deliberately omitted: it is unverified.
 */
export class BaseContentBuilder {
	constructor(private readonly entityTypeKey: string) {}

	build(type: EntityType): string {
		const props = type.schema.properties;
		const lines: string[] = [
			'filters:',
			`  and:`,
			`    - ${singleQuoted(`${this.propertyRef(this.entityTypeKey)} == ${JSON.stringify(type.id)}`)}`,
		];
		// Obsidian creates notes from the base's New button in the folder named by an inFolder filter.
		const folder = type.vaultFolder;
		if (folder !== '' && !folder.includes('{')) lines.push(`    - ${singleQuoted(`file.inFolder(${JSON.stringify(folder)})`)}`);
		if (props.length > 0) {
			lines.push('properties:');
			for (const p of props) {
				lines.push(`  ${yamlKey(`note.${p.key}`)}:`, `    displayName: ${JSON.stringify(p.label)}`);
			}
		}
		lines.push(
			'views:',
			'  - type: table',
			`    name: ${JSON.stringify(type.name)}`,
			'    order:',
			'      - file.name',
			...props.map((p) => `      - ${yamlKey(`note.${p.key}`)}`),
		);
		return `${lines.join('\n')}\n`;
	}

	private propertyRef(key: string): string {
		return IDENTIFIER.test(key) ? key : `note[${JSON.stringify(key)}]`;
	}
}

function yamlKey(key: string): string {
	return PLAIN_KEY.test(key) ? key : JSON.stringify(key);
}

function singleQuoted(text: string): string {
	return `'${text.replace(/'/g, "''")}'`;
}
