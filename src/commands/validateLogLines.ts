import { parseWikiLink } from '../domain/properties/EntityReferencePropertyType';
import type { LogType } from '../domain/logs/LogType';
import { LogLineValidator } from '../domain/logs/LogLineValidator';
import { EntityResolver } from '../services/EntityResolver';
import { LogLineScanner, type ScannedLogLine } from '../services/LogLineScanner';
import type { Command, CommandContext } from './CommandContext';

const MAX_REPORTED = 5;
const ENTITY_REFERENCE_TYPE_ID = 'entityReference';

/** Checks every log line in the vault against its log type. Read-only: nothing is written. */
export class ValidateLogLinesCommand implements Command {
	readonly id = 'validate-log-lines';
	readonly name = 'Validate log lines';

	constructor(private readonly context: CommandContext) {}

	async run(): Promise<void> {
		const { reader, logTypes, propertyTypes, schemas, repository, notifier } = this.context;
		const scanner = new LogLineScanner();
		const validator = new LogLineValidator(propertyTypes);
		const resolver = new EntityResolver(schemas, repository);
		const linkChecks = new Map<string, Promise<boolean>>();
		let checked = 0;
		let invalid = 0;
		const problems: string[] = [];
		for (const path of await reader.listNotes('')) {
			try {
				const text = await reader.read(path);
				if (!LogLineScanner.mayContainLogLines(text)) continue;
				for (const line of scanner.scan(text)) {
					checked++;
					const where = `${path}:${line.lineNumber}`;
					const type = logTypes.get(line.parsed.logTypeId ?? '');
					if (type === undefined) {
						invalid++;
						problems.push(`${where}: unknown log type "${line.parsed.logTypeId ?? ''}"`);
						continue;
					}
					const found = validator.validate(line.parsed, type).issues.map((i) => `${i.key}: ${i.message}`);
					found.push(...(await this.brokenLinks(line, type, resolver, linkChecks)));
					if (found.length === 0) continue;
					invalid++;
					for (const message of found) problems.push(`${where}: ${message}`);
				}
			} catch (error) {
				problems.push(`${path}: ${error instanceof Error ? error.message : String(error)}`);
			}
		}
		if (problems.length === 0) {
			notifier.info(`Checked ${checked} log lines: no problems`);
			return;
		}
		const shown = problems.slice(0, MAX_REPORTED);
		const more = problems.length > shown.length ? ` (and ${problems.length - shown.length} more)` : '';
		notifier.error(`Checked ${checked} log lines: ${invalid} with problems. ${shown.join('; ')}${more}`);
	}

	private async brokenLinks(
		line: ScannedLogLine,
		type: LogType,
		resolver: EntityResolver,
		cache: Map<string, Promise<boolean>>,
	): Promise<string[]> {
		const broken: string[] = [];
		for (const definition of type.schema.properties) {
			const field = line.parsed.get(definition.key);
			const targetType = definition.options.targetEntityTypeId;
			if (field === undefined || definition.typeId !== ENTITY_REFERENCE_TYPE_ID || targetType === undefined) continue;
			for (const item of definition.options.multiple === true ? field.items : [field.text]) {
				const link = parseWikiLink(item);
				if (link === null) continue;
				const name = link.target.split('/').pop() ?? link.target;
				const query = `${targetType}: ${name}`;
				let exists = cache.get(query);
				if (exists === undefined) {
					exists = resolver.resolve(query).then((result) => result.kind === 'open');
					cache.set(query, exists);
				}
				if (!(await exists)) broken.push(`${definition.key}: broken link ${item}`);
			}
		}
		return broken;
	}
}
