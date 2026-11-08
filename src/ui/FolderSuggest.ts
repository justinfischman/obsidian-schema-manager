import { AbstractInputSuggest, type App } from 'obsidian';
import { filterFolders } from './state/folderSuggestions';

/** Suggests existing vault folders under a text input. */
export class FolderSuggest extends AbstractInputSuggest<string> {
	constructor(
		app: App,
		private readonly input: HTMLInputElement,
		private readonly onPick: (path: string) => void,
		/** Vault folder the suggested paths are relative to; blank for the vault root. */
		private readonly root: () => string = () => '',
	) {
		super(app, input);
	}

	protected getSuggestions(query: string): string[] {
		const root = this.root();
		const paths = this.app.vault.getAllFolders(false).map((folder) => folder.path);
		const inside = root === '' ? paths : paths.filter((p) => p.startsWith(`${root}/`)).map((p) => p.slice(root.length + 1));
		return filterFolders(inside, query);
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
