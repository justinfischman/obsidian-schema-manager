import type { ApiLogTypes, LogLineApiDeps } from '../../src/api/LogLineApi';
import type { LineInserter } from '../../src/ports/LineInserter';
import { expenseType, registry } from '../domain/logs/fixtures';

/** A line writer over a set of existing notes. Like the real one it never creates a note. */
export class FakeLineWriter implements LineInserter {
	readonly notes = new Map<string, string[]>();
	readonly inserted: string[] = [];
	hasEditor = true;

	insertAtCursor(text: string): boolean {
		return this.insertLineAtCursor(text);
	}

	insertLineAtCursor(text: string): boolean {
		if (!this.hasEditor) return false;
		this.inserted.push(text);
		return true;
	}

	async appendToNote(path: string, text: string): Promise<void> {
		const lines = this.notes.get(path);
		if (lines === undefined) throw new Error(`Cannot add the line: note ${path} does not exist`);
		lines.push(text);
	}
}

export function expenseTypes(): ApiLogTypes {
	const type = expenseType();
	return { get: (id) => (id === type.id ? type : undefined), list: () => [type] };
}

export function logLineDeps(writer: FakeLineWriter, activeFilePath?: string): LogLineApiDeps {
	return { logTypes: expenseTypes(), propertyTypes: registry, writer, activeFilePath: () => activeFilePath };
}
