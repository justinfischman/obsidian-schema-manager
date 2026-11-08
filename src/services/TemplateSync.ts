import type { EntityType } from '../domain/EntityType';
import type { FileReader } from '../ports/FileReader';
import type { FileWriter } from '../ports/FileWriter';
import type { TemplateEngine } from '../ports/TemplateEngine';
import { filePathProblem, propertyKeyProblem } from './safePaths';

/** Marker lines are YAML comments so they are valid inside template frontmatter. */
export const BLOCK_START = '# schema-manager:start';
export const BLOCK_END = '# schema-manager:end';

export type TemplateSyncStatus = 'created' | 'updated' | 'unchanged' | 'damaged' | 'refused';

export interface TemplateSyncResult {
	readonly status: TemplateSyncStatus;
	readonly path?: string;
	/** Set for `damaged` and `refused`: why nothing was written. */
	readonly problem?: string;
}

interface MarkerHit {
	readonly kind: 'start' | 'end';
	readonly index: number;
	readonly length: number;
}

const BOM = '\uFEFF';
const BLOCK_REGION = /^# schema-manager:start[\s\S]*?^# schema-manager:end[^\n]*$/m;
const TOP_LEVEL_KEY = /^(?:"([^"]*)"|'([^']*)'|([^\s#:'"-][^:#]*?))[ \t]*:(?:[ \t]|\r?$)/;
const MARKER_LINE = /^# schema-manager:(start|end)[ \t]*(?=\r?$)/gm;
const FRONTMATTER = /^---[ \t]*\r?\n([\s\S]*?)^---[ \t]*(?:\r?\n|$)/my;

/** Keeps the schema-generated block of an entity type's template note current. */
export class TemplateSync {
	constructor(
		private readonly reader: FileReader,
		private readonly writer: FileWriter,
		private readonly engine: TemplateEngine,
	) {}

	/** Rewrites only the managed block; creates the template when missing. Never writes on a problem. */
	async sync(entityType: EntityType): Promise<TemplateSyncResult> {
		const path = entityType.templatePath;
		const problem = pathProblem(path) ?? keyProblem(entityType);
		if (problem || path === undefined) return { status: 'refused', path, problem: problem ?? 'has no templatePath' };
		const lines = entityType.schema.properties.map((p) => `${p.key}: ${JSON.stringify(p.defaultValue ?? null)}`);

		if (!(await this.reader.exists(path))) {
			await this.writer.create(path, `---\n${buildBlock(lines, '\n')}\n---\n`);
			return { status: 'created', path };
		}
		const current = await this.reader.read(path);
		const bom = current.startsWith(BOM) ? BOM : '';
		const next = applyBlock(current.slice(bom.length), lines, entityType.schema.properties.map((p) => p.key));
		if ('content' in next) next.content = bom + next.content;
		if ('problem' in next) return { status: 'damaged', path, problem: next.problem };
		if (next.content === current) return { status: 'unchanged', path };
		await this.writer.write(path, next.content);
		return { status: 'updated', path };
	}

	/** Renders the entity type's template for a new note named `name` and returns the content. */
	async renderNew(entityType: EntityType, name: string): Promise<string> {
		return this.renderFrom(entityType, name, entityType.templatePath);
	}

	/** Like `renderNew`, but from an explicit template note. The path gets the same safety checks. */
	async renderFrom(entityType: EntityType, name: string, path: string | undefined): Promise<string> {
		const problem = pathProblem(path);
		if (problem || path === undefined) throw new Error(`templatePath ${problem ?? 'is not set'}`);
		if (!(await this.reader.exists(path))) throw new Error(`Template not found: ${path}`);
		return this.engine.render(entityType, name, await this.reader.read(path));
	}
}

function pathProblem(path: string | undefined): string | null {
	return path === undefined ? 'is not set' : filePathProblem(path);
}

function keyProblem(entityType: EntityType): string | null {
	for (const p of entityType.schema.properties) {
		const problem = propertyKeyProblem(p.key);
		if (problem) return problem;
	}
	return null;
}

function buildBlock(lines: readonly string[], eol: string): string {
	return [BLOCK_START, ...lines, BLOCK_END].join(eol);
}

/** Returns the template with its managed block replaced (or inserted), or the reason it is damaged. */
function applyBlock(
	text: string,
	lines: readonly string[],
	keys: readonly string[],
): { content: string } | { problem: string } {
	const eol = text.includes('\r\n') ? '\r\n' : '\n';
	const block = buildBlock(lines, eol);
	const hits: MarkerHit[] = [...text.matchAll(MARKER_LINE)].map((m) => ({
		kind: m[1] === 'start' ? 'start' : 'end',
		index: m.index,
		length: m[0].length,
	}));
	const fm = matchFrontmatter(text);
	if (fm === 'unterminated') return { problem: 'frontmatter is not closed' };

	const conflict = fm === null ? null : outsideKeyConflict(text, fm, keys);
	if (conflict) return { problem: `key "${conflict}" already exists in the frontmatter outside the managed block` };

	if (hits.length === 0) {
		if (fm === null) return { content: `---${eol}${block}${eol}---${eol}${text}` };
		return { content: text.slice(0, fm.closeAt) + block + eol + text.slice(fm.closeAt) };
	}
	const starts = hits.filter((h) => h.kind === 'start');
	const ends = hits.filter((h) => h.kind === 'end');
	const start = starts[0];
	const end = ends[0];
	if (starts.length !== 1 || ends.length !== 1 || !start || !end) {
		return { problem: `expected one start and one end marker, found ${starts.length} and ${ends.length}` };
	}
	if (end.index < start.index) return { problem: 'end marker comes before start marker' };
	if (fm === null || start.index < fm.openEnd || end.index + end.length > fm.closeAt) {
		return { problem: 'markers are not inside the frontmatter' };
	}
	return { content: text.slice(0, start.index) + block + text.slice(end.index + end.length) };
}

function matchFrontmatter(text: string): { openEnd: number; closeAt: number } | 'unterminated' | null {
	if (!/^---[ \t]*\r?\n/.test(text)) return null;
	FRONTMATTER.lastIndex = 0;
	const match = FRONTMATTER.exec(text);
	if (!match) return 'unterminated';
	const inner = match[1] ?? '';
	const openEnd = text.indexOf('\n') + 1;
	return { openEnd, closeAt: openEnd + inner.length };
}

/** First schema key that the frontmatter declares outside the managed block, or null. */
function outsideKeyConflict(text: string, fm: { openEnd: number; closeAt: number }, keys: readonly string[]): string | null {
	const outside = text.slice(fm.openEnd, fm.closeAt).replace(BLOCK_REGION, '');
	const present = new Set<string>();
	for (const line of outside.split('\n')) {
		const m = TOP_LEVEL_KEY.exec(line);
		const key = m?.[1] ?? m?.[2] ?? m?.[3];
		if (key !== undefined) present.add(key.trim());
	}
	return keys.find((k) => present.has(k)) ?? null;
}
