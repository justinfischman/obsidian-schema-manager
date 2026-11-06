import { Notice, Plugin } from 'obsidian';
import { compose } from './compose';
import { SettingsStore } from './services/SettingsStore';
import { BasesSection } from './ui/settings/BasesSection';
import { LinksSection } from './ui/settings/LinksSection';
import { SchemaChangesSection } from './ui/settings/SchemaChangesSection';
import { SettingsTab } from './ui/settings/SettingsTab';
import { StatusSection } from './ui/settings/StatusSection';
import { TemplatesSection } from './ui/settings/TemplatesSection';

export default class SchemaManagerPlugin extends Plugin {
	async onload(): Promise<void> {
		const settings = new SettingsStore(await this.loadData(), (next) => this.saveData(next));
		const composition = compose(this.app, () => settings.get());
		composition.commands.register(this);
		this.register(composition.automation.start());
		this.addSettingTab(
			new SettingsTab(this.app, this, () => [
				new StatusSection(composition.status),
				new SchemaChangesSection(settings),
				new TemplatesSection(settings),
				new BasesSection(settings),
				new LinksSection(settings),
			]),
		);
		// Reading the schema files waits for the vault index, so it is deferred until the workspace is ready.
		this.app.workspace.onLayoutReady(() => {
			composition.loadTypes().catch((error: unknown) => {
				new Notice(`Schema Manager could not load entity types: ${error instanceof Error ? error.message : String(error)}`);
			});
		});
	}
}
