import { Notice, Plugin } from 'obsidian';
import { compose } from './compose';
import { loadSettings, type SchemaManagerSettings } from './settings';

export default class SchemaManagerPlugin extends Plugin {
	private settings: SchemaManagerSettings = loadSettings(undefined);

	async onload(): Promise<void> {
		this.settings = loadSettings(await this.loadData());
		const composition = compose(this.app, () => this.settings);
		composition.commands.register(this);
		this.register(composition.automation.start());
		// Reading the schema files waits for the vault index, so it is deferred until the workspace is ready.
		this.app.workspace.onLayoutReady(() => {
			composition.loadTypes().catch((error: unknown) => {
				new Notice(`Schema Manager could not load entity types: ${error instanceof Error ? error.message : String(error)}`);
			});
		});
	}
}
