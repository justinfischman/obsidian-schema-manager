import type { EntityType } from '../domain/EntityType';
import type { FrontmatterValue } from '../domain/PropertyDefinition';
import type { Clock } from '../ports/Clock';
import type { TemplateEngine } from '../ports/TemplateEngine';

/** Matches a Templater block (kept verbatim) or one of our `{{token}}` placeholders. */
const TOKEN_PATTERN = /<%[\s\S]*?%>|\{\{\s*([^{}]*?)\s*\}\}/g;
const FRONTMATTER_PATTERN = /^---[ \t]*\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/;
/** Plain scalars that YAML would read as another type, or that begin with an indicator. */
const AMBIGUOUS_SCALAR = /^(?:true|false|yes|no|on|off|null|~|[-+]?(?:\d[\d_]*\.?\d*|\.\d+)(?:e[-+]?\d+)?|0x[0-9a-f]+)$/i;
const LEADING_INDICATOR = /^[\s\-?:,[\]{}#&*!|>'"%@`]/;

/**
 * Renders `{{title}}`, `{{name}}`, `{{date}}`, `{{time}}` and `{{<property key>}}`
 * (the schema default). Unknown tokens and Templater `<% %>` tags stay untouched.
 */
export class BuiltinTemplateEngine implements TemplateEngine {
	constructor(private readonly clock: Clock) {}

	async render(entityType: EntityType, name: string, template: string): Promise<string> {
		try {
			return this.renderTokens(entityType, name, String(template));
		} catch {
			return typeof template === 'string' ? template : '';
		}
	}

	private renderTokens(entityType: EntityType, name: string, template: string): string {
		const frontmatterEnd = FRONTMATTER_PATTERN.exec(template)?.[0].length ?? 0;
		const now = this.clock.now();
		return template.replace(TOKEN_PATTERN, (match: string, token: string | undefined, offset: number) => {
			if (token === undefined) return match;
			const value = this.valueFor(entityType, token, name, now);
			if (value === undefined) return match;
			if (offset >= frontmatterEnd) return plainText(value);
			return frontmatterText(value, template.slice(lineStart(template, offset), offset));
		});
	}

	private valueFor(entityType: EntityType, token: string, name: string, now: Date): FrontmatterValue | undefined {
		switch (token) {
			case 'title':
			case 'name':
				return name;
			case 'date':
				return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
			case 'time':
				return `${pad(now.getHours())}:${pad(now.getMinutes())}`;
			default: {
				const property = entityType.schema.properties.find((p) => p.key === token);
				if (property === undefined) return undefined;
				return property.defaultValue ?? '';
			}
		}
	}
}

function pad(n: number): string {
	return String(n).padStart(2, '0');
}

function lineStart(text: string, offset: number): number {
	return text.lastIndexOf('\n', offset - 1) + 1;
}

function plainText(value: FrontmatterValue): string {
	if (value === null) return '';
	if (typeof value === 'object') return value.map((v) => plainText(v)).join(', ');
	return String(value);
}

/** Formats a value for a YAML position; `linePrefix` shows whether we are already inside quotes. */
function frontmatterText(value: FrontmatterValue, linePrefix: string): string {
	const text = plainText(value);
	if (count(linePrefix, '"') % 2 === 1) return text.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r?\n/g, '\\n');
	if (count(linePrefix, "'") % 2 === 1) return text.replace(/'/g, "''");
	return yamlValue(value);
}

function yamlValue(value: FrontmatterValue): string {
	if (value === null) return '';
	if (typeof value === 'object') return `[${value.map((v) => yamlValue(v) || 'null').join(', ')}]`;
	if (typeof value === 'string') return needsQuotes(value) ? JSON.stringify(value) : value;
	return String(value);
}

function needsQuotes(text: string): boolean {
	if (text === '') return true;
	if (text !== text.trim() || LEADING_INDICATOR.test(text) || AMBIGUOUS_SCALAR.test(text)) return true;
	return /: |:$| #|[\r\n\t]/.test(text) || text.includes(',') || text.includes('[') || text.includes(']') || text.includes('{') || text.includes('}');
}

function count(text: string, char: string): number {
	return text.split(char).length - 1;
}
