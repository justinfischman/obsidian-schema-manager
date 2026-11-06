import { Notice, Plugin } from 'obsidian';
import { compose } from './compose';
import { SettingsStore } from './services/SettingsStore';
import { createSettingsSections } from './ui/settings/createSettingsSections';
import { SettingsTab } from './ui/settings/SettingsTab';

export default class SchemaManagerPlugin extends Plugin {
	async onload(): Promise<void> {
		const settings = new SettingsStore(await this.loadData(), (next) => this.saveData(next));
		const composition = compose(this.app, () => settings.get());
		composition.commands.register(this);
		this.register(composition.automation.start());
		const tab: SettingsTab = new SettingsTab(this.app, this, () =>
			createSettingsSections({
				settings,
				status: composition.status,
				entityTypes: composition.entityTypes,
				schemaPort: composition.schemaPort,
				pluginVersion: this.manifest.version,
				confirm: composition.confirm,
				refresh: () => tab.display(),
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
