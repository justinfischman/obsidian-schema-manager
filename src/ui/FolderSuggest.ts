import { AbstractInputSuggest, type App } from 'obsidian';
import { filterFolders } from './state/folderSuggestions';

/** Suggests existing vault folders under a text input. */
export class FolderSuggest extends AbstractInputSuggest<string> {
	constructor(
		app: App,
		private readonly input: HTMLInputElement,
		private readonly onPick: (path: string) => void,
	) {
		super(app, input);
	}

	protected getSuggestions(query: string): string[] {
		return filterFolders(this.app.vault.getAllFolders(false).map((folder) => folder.path), query);
	}

	renderSuggestion(path: string, el: HTMLElement): void {
		el.setText(path);
	}

	selectSuggestion(path: string): void {
		this.input.value = path;
		this.onPick(path);
		this.close();
	}
}
