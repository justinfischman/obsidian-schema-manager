import {
	EditorSuggest,
	type App,
	type Editor,
	type EditorPosition,
	type EditorSuggestContext,
	type EditorSuggestTriggerInfo,
	type TFile,
} from 'obsidian';
import type { EntitySuggestion } from '../services/EntitySuggestions';
import type { InlineMatch, InlineSuggestEngine } from './InlineSuggestEngine';

/** Thin Obsidian shell over `InlineSuggestEngine`: popup, footer hint and editor plumbing only. */
export class InlineEntitySuggest extends EditorSuggest<EntitySuggestion> {
	constructor(
		app: App,
		private readonly engine: InlineSuggestEngine,
	) {
		super(app);
		this.setInstructions([
			{ command: '↵', purpose: 'select' },
			{ command: 'esc', purpose: 'dismiss' },
		]);
	}

	onTrigger(cursor: EditorPosition, editor: Editor, _file: TFile | null): EditorSuggestTriggerInfo | null {
		const match = this.engine.locate(editor.getLine(cursor.line).slice(0, cursor.ch));
		if (match === undefined) return null;
		return {
			start: { line: cursor.line, ch: match.parse.start },
			end: cursor,
			query: match.typed,
		};
	}

	async getSuggestions(context: EditorSuggestContext): Promise<EntitySuggestion[]> {
		const match = this.matchAt(context);
		return match === undefined ? [] : this.engine.suggest(match);
	}

	renderSuggestion(item: EntitySuggestion, el: HTMLElement): void {
		el.setText(item.label);
	}

	selectSuggestion(item: EntitySuggestion): void {
		const context = this.context;
		if (context === null) return;
		const match = this.matchAt(context);
		if (match === undefined) return;
		void this.engine.apply(item, match, context.end.line, context.editor);
	}

	private matchAt(context: EditorSuggestContext): InlineMatch | undefined {
		return this.engine.locate(context.editor.getLine(context.end.line).slice(0, context.end.ch));
	}
}
