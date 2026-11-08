import type { Notifier } from '../ports/Notifier';

export const URI_ACTION = 'schema-manager';

/** Automation permissions, read fresh on every request. */
export interface AutomationPermissions {
	readonly allowMutations: boolean;
	readonly confirmMutations: boolean;
}

export type UriRequest =
	| { readonly action: 'pick'; readonly type: string; readonly query: string }
	| { readonly action: 'create'; readonly type: string; readonly name: string; readonly templatePath?: string }
	| { readonly action: 'open'; readonly type: string; readonly name: string }
	| { readonly action: 'schema'; readonly type: string }
	| {
			readonly action: 'log';
			readonly type: string;
			readonly text: string;
			/** Raw field values by key; list fields are comma-separated. */
			readonly fields: Readonly<Record<string, string>>;
			readonly note?: string;
			readonly date?: string;
	  };

/** Thrown for a malformed request. The message is shown to the user. */
export class UriRequestError extends Error {
	constructor(message: string) {
		super(message);
		this.name = 'UriRequestError';
	}
}

const ACTIONS = ['pick', 'create', 'open', 'schema', 'log'] as const;

/** Parameters with a meaning of their own; `action` and `vault` are added by Obsidian. Everything else is a field. */
const LOG_RESERVED_PARAMS: readonly string[] = ['op', 'type', 'text', 'note', 'date', 'action', 'vault'];

function required(params: Readonly<Record<string, string>>, key: string, action: string): string {
	const value = params[key]?.trim();
	if (!value) throw new UriRequestError(`The "${action}" action needs a "${key}" parameter`);
	return value;
}

/**
 * Turns raw URI parameters into a typed request. Throws `UriRequestError` when invalid.
 * The operation is read from `op`: Obsidian overwrites the `action` parameter with the handler name.
 */
export function parseUriRequest(params: Readonly<Record<string, string>>): UriRequest {
	const action = params['op']?.trim();
	if (!action) throw new UriRequestError('Missing "op" parameter');
	switch (action) {
		case 'pick':
			return { action, type: required(params, 'type', action), query: params['query'] ?? '' };
		case 'create': {
			const templatePath = params['templatePath']?.trim();
			return {
				action,
				type: required(params, 'type', action),
				name: required(params, 'name', action),
				...(templatePath ? { templatePath } : {}),
			};
		}
		case 'open':
			return {
				action,
				type: required(params, 'type', action),
				name: required(params, 'name', action),
			};
		case 'schema':
			return { action, type: required(params, 'type', action) };
		case 'log': {
			const note = params['note']?.trim();
			const date = params['date']?.trim();
			const fields = Object.fromEntries(
				Object.entries(params).filter(([key]) => !LOG_RESERVED_PARAMS.includes(key)),
			);
			return {
				action,
				type: required(params, 'type', action),
				text: required(params, 'text', action),
				fields,
				...(note ? { note } : {}),
				...(date ? { date } : {}),
			};
		}
		default:
			throw new UriRequestError(
				`Unknown op "${action}". Expected one of: ${ACTIONS.join(', ')}`,
			);
	}
}

/** What the handler calls once a request is accepted. Satisfied by `PublicApi` plus a schema view. */
export interface UriTargets {
	pickEntities(typeId: string, query: string): Promise<{ readonly path: string } | undefined>;
	createEntity(typeId: string, name: string, templatePath?: string): Promise<{ readonly path: string }>;
	openEntity(typeId: string, name: string): Promise<unknown>;
	/** Shows the type's schema (for example by opening the schema editor). */
	showSchema(typeId: string): Promise<void>;
	/** Adds a log line to the given note, or at the cursor of the active editor; resolves to the line. */
	appendLogLine(
		typeId: string,
		text: string,
		fields: Readonly<Record<string, string>>,
		options: { readonly notePath?: string; readonly date?: string },
	): Promise<string>;
}

export interface UriHandlerDeps {
	readonly targets: UriTargets;
	readonly permissions: () => AutomationPermissions;
	readonly confirm: (message: string) => Promise<boolean>;
	readonly notifier: Notifier;
	readonly openFile: (path: string) => Promise<void>;
}

/** Handles `obsidian://schema-manager?...` requests. Never throws; failures become notices. */
export class UriHandler {
	constructor(private readonly deps: UriHandlerDeps) {}

	async handle(params: Readonly<Record<string, string>>): Promise<void> {
		try {
			await this.run(parseUriRequest(params));
		} catch (error) {
			this.deps.notifier.error(error instanceof Error ? error.message : String(error));
		}
	}

	private async run(request: UriRequest): Promise<void> {
		const { targets } = this.deps;
		switch (request.action) {
			case 'pick': {
				const ref = await targets.pickEntities(request.type, request.query);
				if (ref) await this.deps.openFile(ref.path);
				return;
			}
			case 'open':
				await targets.openEntity(request.type, request.name);
				return;
			case 'schema':
				await targets.showSchema(request.type);
				return;
			case 'create': {
				if (!(await this.mutationAllowed(request))) return;
				const ref = await targets.createEntity(request.type, request.name, request.templatePath);
				await this.deps.openFile(ref.path);
				return;
			}
			case 'log': {
				if (!(await this.mutationAllowed(request))) return;
				await targets.appendLogLine(request.type, request.text, request.fields, {
					...(request.note === undefined ? {} : { notePath: request.note }),
					...(request.date === undefined ? {} : { date: request.date }),
				});
				this.deps.notifier.info(
					`Schema manager: added a ${request.type} log line${request.note ? ` to ${request.note}` : ''}.`,
				);
				return;
			}
		}
	}

	/** Mutations need the setting enabled and, when configured, the user's confirmation. */
	private async mutationAllowed(request: Extract<UriRequest, { action: 'create' | 'log' }>): Promise<boolean> {
		const permissions = this.deps.permissions();
		if (!permissions.allowMutations) {
			this.deps.notifier.error(
				'Schema manager: changes through links are turned off. Turn them on in the automation settings.',
			);
			return false;
		}
		if (!permissions.confirmMutations) return true;
		const accepted = await this.deps.confirm(
			`${this.describe(request)} Allow it?`,
		);
		if (!accepted) this.deps.notifier.info('Schema manager: the request was declined.');
		return accepted;
	}

	private describe(request: Extract<UriRequest, { action: 'create' | 'log' }>): string {
		if (request.action === 'log') {
			return `A link wants to add the ${request.type} log line "${request.text}"${request.note ? ` to ${request.note}` : ' to the open note'}.`;
		}
		return `A link wants to create "${request.name}" as a new ${request.type}${request.templatePath ? ` using template "${request.templatePath}"` : ''}.`;
	}
}
