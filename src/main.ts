import { Notice, Plugin } from 'obsidian';
import type { PublicApi } from './api/PublicApi';
import { URI_ACTION } from './api/UriHandler';
import { InlineEntitySuggest } from './editor/InlineEntitySuggest';
import { InlineLogSuggest } from './editor/InlineLogSuggest';
import { compose } from './compose';
import { SettingsStore } from './services/SettingsStore';
import { createSettingsSections } from './ui/settings/createSettingsSections';
import { SettingsTab } from './ui/settings/SettingsTab';

export default class SchemaManagerPlugin extends Plugin {
	/** For other plugins: `app.plugins.plugins['schema-manager'].api`. Set once the plugin has loaded. */
	api?: PublicApi;

	async onload(): Promise<void> {
		const settings = new SettingsStore(await this.loadData(), (next) => this.saveData(next));
		const composition = compose(
			this.app,
			() => settings.get(),
			(listener) => settings.subscribe(listener),
			(patch) => settings.update(patch),
		);
		this.api = composition.api;
		composition.commands.register(this);
		this.registerObsidianProtocolHandler(URI_ACTION, (params) => {
			void composition.uri.handle(params);
		});
		this.register(composition.automation.start());
		this.register(composition.keyboard.startTypeCommands(this));
		this.registerEditorSuggest(new InlineEntitySuggest(this.app, composition.keyboard.inline));
		this.registerEditorSuggest(new InlineLogSuggest(this.app, composition.keyboard.inlineLog));
		const tab: SettingsTab = new SettingsTab(this.app, this, () =>
			createSettingsSections({
				settings,
				status: composition.status,
				entityTypes: composition.entityTypes,
				logTypes: composition.logTypeEditing,
				schemaPort: composition.schemaPort,
				migrationHistory: composition.migrationHistory,
				pluginVersion: this.manifest.version,
				confirm: composition.confirm,
				refresh: () => tab.refresh(),
			}),
		);
		this.addSettingTab(tab);
		// Reading the schema files waits for the vault index, so it is deferred until the workspace is ready.
		this.app.workspace.onLayoutReady(() => {
			composition.loadTypes().catch((error: unknown) => {
				new Notice(`Schema Manager could not load entity types: ${error instanceof Error ? error.message : String(error)}`);
			});
		});
	}
}
