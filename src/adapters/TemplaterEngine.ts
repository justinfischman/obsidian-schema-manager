import type { EntityType } from '../domain/EntityType';
import type { Notifier } from '../ports/Notifier';
import type { TemplateEngine } from '../ports/TemplateEngine';
import { TEMPLATER_ID, TEMPLATER_INSTALL_URL, type PluginDetector } from './PluginDetector';

/**
 * Templater's `RunMode.CreateNewFromTemplate`. UNVERIFIED: read from Templater source, not
 * a stable contract (ADR 0003); injectable so it can be corrected without code changes.
 */
export const TEMPLATER_RUN_MODE_CREATE_NEW = 0;

/** The members of Templater's internal `Templater` class that we use; each is feature-detected. */
interface TemplaterApi {
	create_running_config?: unknown;
	parse_template?: unknown;
}

interface TemplaterPlugin {
	templater?: TemplaterApi;
}

const UNRENDERED_NOTICE = 'Templater tags were left unrendered.';
const LOADING_NOTICE = 'Templater is still loading, so its tags were left unrendered.';
const MISSING_NOTICE = `${UNRENDERED_NOTICE} Install Templater to render them: ${TEMPLATER_INSTALL_URL}`;

export type ResolveTemplateFile = (path: string) => unknown;

/**
 * Renders built-in tokens with the fallback engine, then hands the result to Templater.
 * The built-in result is kept whenever Templater is missing, not loaded, changed or throws.
 * Availability is re-checked on every call.
 *
 * Known limitation: the target file is the template file itself (no note exists yet), so
 * `tp.file.title` names the template rather than the new note.
 */
export class TemplaterEngine implements TemplateEngine {
	private noticeShown = false;

	constructor(
		private readonly detector: PluginDetector,
		private readonly resolveFile: ResolveTemplateFile,
		private readonly fallback: TemplateEngine,
		private readonly notifier: Notifier,
		private readonly runMode: number = TEMPLATER_RUN_MODE_CREATE_NEW,
	) {}

	async render(entityType: EntityType, name: string, template: string): Promise<string> {
		// Built-in tokens first, so output matches the no-Templater case; `<% %>` is left intact.
		const prepared = await this.prepare(entityType, name, template);
		const plugin = this.detector.get<TemplaterPlugin>(TEMPLATER_ID);
		if (plugin === undefined) {
			this.notifyOnce(this.detector.isListedEnabled(TEMPLATER_ID) ? LOADING_NOTICE : MISSING_NOTICE);
			return prepared;
		}
		try {
			const rendered = await this.parse(plugin, entityType, prepared);
			if (rendered !== undefined) return rendered;
		} catch {
			// A Templater failure partway through may already have run template side effects.
			// The pre-pass result is returned unchanged, so the fallback does not run twice.
		}
		this.notifyOnce(UNRENDERED_NOTICE);
		return prepared;
	}

	private async prepare(entityType: EntityType, name: string, template: string): Promise<string> {
		try {
			return await this.fallback.render(entityType, name, template);
		} catch {
			return template;
		}
	}

	private async parse(plugin: TemplaterPlugin, entityType: EntityType, template: string): Promise<string | undefined> {
		const api = plugin.templater;
		if (typeof api !== 'object' || api === null) return undefined;
		const { create_running_config: createConfig, parse_template: parseTemplate } = api;
		if (typeof createConfig !== 'function' || typeof parseTemplate !== 'function') return undefined;
		if (entityType.templatePath === undefined) return undefined;
		const file = this.resolveFile(entityType.templatePath);
		if (file === undefined || file === null) return undefined;
		const config: unknown = createConfig.call(api, file, file, this.runMode);
		const result: unknown = await parseTemplate.call(api, config, template);
		return typeof result === 'string' ? result : undefined;
	}

	private notifyOnce(message: string): void {
		if (this.noticeShown) return;
		this.noticeShown = true;
		try {
			this.notifier.info(message);
		} catch {
			// A failing notice must never fail the command.
		}
	}
}
