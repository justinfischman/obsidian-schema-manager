import { PublicApi, type ApiMentions, type ApiPicker, type ApiRepository, type ApiTemplates } from './api/PublicApi';
import { UriHandler, type UriTargets } from './api/UriHandler';
import type { EntityRef } from './domain/EntityRef';
import type { ApiLogTypes } from './api/LogLineApi';
import type { PropertyTypeRegistry } from './domain/properties/PropertyTypeRegistry';
import type { LineInserter } from './ports/LineInserter';
import type { Notifier } from './ports/Notifier';
import type { SchemaManagerSettings } from './settings';
import type { SchemaRegistry } from './services/SchemaRegistry';
import type { EntityPickerDialog } from './ui/contracts';

export interface ApiCompositionDeps {
	readonly picker: EntityPickerDialog;
	readonly repository: ApiRepository;
	readonly schemas: SchemaRegistry;
	readonly templates: ApiTemplates;
	readonly mentions: ApiMentions;
	readonly settings: () => SchemaManagerSettings;
	readonly notifier: Notifier;
	readonly confirm: (message: string) => Promise<boolean>;
	readonly openFile: (path: string) => Promise<void>;
	readonly logTypes: ApiLogTypes;
	readonly propertyTypes: PropertyTypeRegistry;
	/** Where log lines are written. */
	readonly lineWriter: LineInserter;
	readonly activeFilePath: () => string | undefined;
	/** Opens the schema editor for an entity type id. */
	readonly editSchema: (typeId: string) => Promise<void>;
}

export interface ApiComposition {
	readonly api: PublicApi;
	readonly uri: UriHandler;
}

/** Adapts the picker dialog to the single-type, single-choice picker the API needs. */
class DialogApiPicker implements ApiPicker {
	constructor(
		private readonly picker: EntityPickerDialog,
		private readonly schemas: SchemaRegistry,
	) {}

	async pick(typeId: string, query: string): Promise<EntityRef | undefined> {
		const type = this.schemas.get(typeId);
		if (!type) return undefined;
		const result = await this.picker.pick({
			types: [{ id: type.id, name: type.name }],
			multiple: false,
			allowCreate: false,
			title: `Pick ${type.name}`,
			initialQuery: query,
		});
		return result?.kind === 'selection' ? result.refs[0] : undefined;
	}
}

/** Builds the public API and the URI handler. Permissions are read from settings on every request. */
export function composeApi(deps: ApiCompositionDeps): ApiComposition {
	const api = new PublicApi({
		picker: new DialogApiPicker(deps.picker, deps.schemas),
		repository: deps.repository,
		schemas: deps.schemas,
		templates: deps.templates,
		mentions: deps.mentions,
		openFile: deps.openFile,
		logLines: {
			logTypes: deps.logTypes,
			propertyTypes: deps.propertyTypes,
			writer: deps.lineWriter,
			activeFilePath: deps.activeFilePath,
		},
	});
	const targets: UriTargets = {
		pickEntities: (typeId, query) => api.pickEntities(typeId, query),
		createEntity: (typeId, name, templatePath) => api.createEntity(typeId, name, templatePath),
		openEntity: (typeId, name) => api.openEntity(typeId, name),
		appendLogLine: (typeId, text, fields, options) => api.appendLogLineFromText(typeId, text, fields, options),
		showSchema: async (typeId) => {
			api.getSchema(typeId);
			await deps.editSchema(typeId);
		},
	};
	const uri = new UriHandler({
		targets,
		permissions: () => ({
			allowMutations: deps.settings().allowUriMutations,
			confirmMutations: deps.settings().confirmUriMutations,
		}),
		confirm: deps.confirm,
		notifier: deps.notifier,
		openFile: deps.openFile,
	});
	return { api, uri };
}
