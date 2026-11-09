import {
	EditorSuggest,
	type App,
	type Editor,
	type EditorPosition,
	type EditorSuggestContext,
	type EditorSuggestTriggerInfo,
	type TFile,
} from 'obsidian';
import type { InlineLogSuggestion } from '../services/InlineLogParser';
import type { InlineLogEngine, InlineLogMatch } from './InlineLogEngine';

/** Thin Obsidian shell over `InlineLogEngine`: popup, footer hint and editor plumbing only. */
export class InlineLogSuggest extends EditorSuggest<InlineLogSuggestion> {
	constructor(
		app: App,
		private readonly engine: InlineLogEngine,
	) {
		super(app);
		this.setInstructions([
			{ command: '↵', purpose: 'open the form' },
			{ command: 'esc', purpose: 'dismiss' },
		]);
	}

	onTrigger(cursor: EditorPosition, editor: Editor, _file: TFile | null): EditorSuggestTriggerInfo | null {
		const match = this.engine.locate(editor.getLine(cursor.line).slice(0, cursor.ch));
		if (match === undefined || this.engine.suggest(match).length === 0) return null;
		return { start: { line: cursor.line, ch: match.parse.start }, end: cursor, query: match.typed };
	}

	getSuggestions(context: EditorSuggestContext): InlineLogSuggestion[] {
		const match = this.matchAt(context);
		return match === undefined ? [] : this.engine.suggest(match);
	}

	renderSuggestion(item: InlineLogSuggestion, el: HTMLElement): void {
		el.setText(item.type.name);
	}

	selectSuggestion(item: InlineLogSuggestion): void {
		const context = this.context;
		if (context === null) return;
		const match = this.matchAt(context);
		if (match === undefined) return;
		this.close();
		void this.engine.apply(item, match, context.end.line, context.editor);
	}

	private matchAt(context: EditorSuggestContext): InlineLogMatch | undefined {
		return this.engine.locate(context.editor.getLine(context.end.line).slice(0, context.end.ch));
	}
}
