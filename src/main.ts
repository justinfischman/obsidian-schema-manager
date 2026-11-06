import { Notice, Plugin } from 'obsidian';

export default class SchemaManagerPlugin extends Plugin {
	onload(): void {
		this.addCommand({
			id: 'show-version',
			name: 'Show version',
			callback: () => new Notice(`Schema Manager ${this.manifest.version}`),
		});
	}
}
