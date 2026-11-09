import type { FileReader } from '../ports/FileReader';
import type { FileWriter } from '../ports/FileWriter';
import type { LineInserter } from '../ports/LineInserter';

/** The part of Obsidian's `Editor` this adapter uses. */
export interface ActiveEditor {
	getCursor(which: 'to'): { readonly line: number; readonly ch: number };
	getLine(line: number): string;
	setCursor(position: { readonly line: number; readonly ch: number }): void;
	replaceSelection(text: string): void;
}

/** Writes lines into the active editor, or appends them to an existing note through the vault ports. */
export class ObsidianEditorInserter implements LineInserter {
	constructor(
		private readonly activeEditor: () => ActiveEditor | undefined,
		private readonly reader: FileReader,
		private readonly writer: FileWriter,
	) {}

	insertAtCursor(text: string): boolean {
		const editor = this.activeEditor();
		if (editor === undefined) return false;
		// Collapse any selection to its end first so the text is inserted after it and nothing is deleted.
		editor.setCursor(editor.getCursor('to'));
		editor.replaceSelection(text);
		return true;
	}

	insertLineAtCursor(text: string): boolean {
		const editor = this.activeEditor();
		if (editor === undefined) return false;
		// A list item only works at the start of a line, so a cursor after other text starts a new line first.
		const end = editor.getCursor('to');
		const startsNewLine = editor.getLine(end.line).slice(0, end.ch).trim() !== '';
		editor.setCursor(end);
		editor.replaceSelection(startsNewLine ? `\n${text}` : text);
		return true;
	}

	async appendToNote(path: string, text: string): Promise<void> {
		if (!(await this.reader.exists(path))) {
			throw new Error(`Cannot add the line: note ${path} does not exist`);
		}
		const current = await this.reader.read(path);
		const separator = current === '' || current.endsWith('\n') ? '' : '\n';
		await this.writer.write(path, `${current}${separator}${text}\n`);
	}
}
