import type { EntityRef } from '../domain/EntityRef';
import type { EntityType } from '../domain/EntityType';
import type { LogType } from '../domain/logs/LogType';
import type { Mention } from '../services/MentionResolver';
import { ApiError } from './ApiError';
import { LogLineApi, type ApiLogLineInput, type ApiLogTypes, type LogLineApiDeps } from './LogLineApi';

export { ApiError };
export type { ApiLogLineInput, ApiLogTypes };

/** Shows the entity picker for one type; resolves to the choice, or undefined when dismissed. */
export interface ApiPicker {
	pick(typeId: string, query: string): Promise<EntityRef | undefined>;
}

/** The entity operations the API needs. Satisfied by `EntityRepository`. */
export interface ApiRepository {
	/** `content` replaces the generated note content when given. */
	create(typeId: string, name: string, content?: string): Promise<EntityRef>;
	findExact(typeId: string, name: string): Promise<EntityRef | undefined>;
}

/** Renders a template note for a new entity. Satisfied by `TemplateSync`; rejects unsafe or missing paths. */
export interface ApiTemplates {
	renderFrom(entityType: EntityType, name: string, templatePath: string): Promise<string>;
}

/** Read access to entity types. Satisfied by `SchemaRegistry`. */
export interface ApiSchemas {
	get(id: string): EntityType | undefined;
	list(): readonly EntityType[];
}

/** Finds the entities a text mentions. Satisfied by `MentionResolver`. */
export interface ApiMentions {
	resolve(text: string, typeIds?: readonly string[]): Promise<Mention[]>;
}

export interface PublicApiDeps {
	readonly picker: ApiPicker;
	readonly repository: ApiRepository;
	readonly schemas: ApiSchemas;
	readonly templates: ApiTemplates;
	readonly mentions: ApiMentions;
	readonly openFile: (path: string) => Promise<void>;
	/** Log line support: types, property types, the line writer and the active note. */
	readonly logLines: LogLineApiDeps;
}

/** The surface other plugins and the URI handler call. No Obsidian types. */
export class PublicApi {
	private readonly logLines: LogLineApi;

	constructor(private readonly deps: PublicApiDeps) {
		this.logLines = new LogLineApi(deps.logLines);
	}

	/** Lets the user pick an entity of the type; undefined when dismissed. */
	async pickEntities(typeId: string, query = ''): Promise<EntityRef | undefined> {
		this.requireType(typeId);
		return this.deps.picker.pick(typeId, query);
	}

	/**
	 * Creates an entity note (a taken name gets a numeric suffix) and returns its reference.
	 * `templatePath` names a vault template note whose rendered content becomes the new note,
	 * instead of the generated frontmatter. It is validated like a type's `templatePath`.
	 */
	async createEntity(typeId: string, name: string, templatePath?: string): Promise<EntityRef> {
		const type = this.requireType(typeId);
		if (name.trim() === '') throw new ApiError('Entity name must not be empty');
		const path = templatePath?.trim();
		if (path === undefined || path === '') return this.deps.repository.create(typeId, name);
		const content = await this.deps.templates.renderFrom(type, name, path);
		return this.deps.repository.create(typeId, name, content);
	}

	/** Opens the entity whose name or alias matches; throws when there is none. */
	async openEntity(typeId: string, name: string): Promise<EntityRef> {
		this.requireType(typeId);
		const ref = await this.deps.repository.findExact(typeId, name);
		if (!ref) throw new ApiError(`No ${typeId} named "${name}"`);
		await this.deps.openFile(ref.path);
		return ref;
	}

	/** The entity type, including its schema. */
	getSchema(typeId: string): EntityType {
		return this.requireType(typeId);
	}

	/** All entity types, including their schemas. */
	listTypes(): readonly EntityType[] {
		return this.deps.schemas.list();
	}

	/** The entities `text` mentions by name or alias, optionally limited to some types. */
	async resolveMentions(text: string, typeIds?: readonly string[]): Promise<Mention[]> {
		return this.deps.mentions.resolve(text, typeIds);
	}

	/** All log types, including their schemas. */
	listLogTypes(): readonly LogType[] {
		return this.logLines.list();
	}

	/** The line a log type would produce for these values; validated like the form, nothing is written. */
	formatLogLine(typeId: string, input: ApiLogLineInput): string {
		return this.logLines.format(typeId, input);
	}

	/**
	 * Adds a log line at the end of an existing note, or without `notePath` at the cursor of the active
	 * editor (an error when none is open). Never creates a note or folder. Returns the line.
	 */
	appendLogLine(typeId: string, input: ApiLogLineInput, notePath?: string): Promise<string> {
		return this.logLines.append(typeId, input, notePath);
	}

	/** Like `appendLogLine` for text values as a link supplies them: list fields are comma-separated, `\,` escapes a comma. */
	appendLogLineFromText(
		typeId: string,
		text: string,
		fields: Readonly<Record<string, string>>,
		options: { readonly notePath?: string; readonly date?: string } = {},
	): Promise<string> {
		const input: ApiLogLineInput = {
			description: text,
			values: this.logLines.valuesFromText(typeId, fields),
			...(options.date === undefined ? {} : { date: options.date }),
		};
		return this.logLines.append(typeId, input, options.notePath);
	}

	private requireType(typeId: string): EntityType {
		const type = this.deps.schemas.get(typeId);
		if (!type) throw new ApiError(`Unknown entity type "${typeId}"`);
		return type;
	}
}
