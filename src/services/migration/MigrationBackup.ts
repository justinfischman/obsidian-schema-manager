import type { FileReader } from '../../ports/FileReader';
import type { HiddenFileStore } from '../../ports/HiddenFileStore';
import { filePathProblem } from '../safePaths';

export const BACKUP_FOLDER = '.schema-manager/backups';

const SAFE_ID = /^[A-Za-z0-9_-]+$/;

/** Copies raw note content under `BACKUP_FOLDER/<recordId>/<note path>` before a migration edits it. */
export class MigrationBackup {
	constructor(
		private readonly reader: FileReader,
		private readonly store: HiddenFileStore,
	) {}

	static pathFor(recordId: string, notePath: string): string {
		if (!SAFE_ID.test(recordId)) throw new Error(`Invalid migration id "${recordId}"`);
		const problem = filePathProblem(notePath);
		if (problem) throw new Error(`Refusing to back up "${notePath}": path ${problem}`);
		return `${BACKUP_FOLDER}/${recordId}/${notePath.replace(/\\/g, '/')}`;
	}

	/**
	 * Backs up every path or throws. All paths are validated before anything is written. An existing
	 * backup is kept, because on a resumed run the note may already be edited.
	 */
	async backUp(recordId: string, notePaths: readonly string[]): Promise<void> {
		const targets = notePaths.map((notePath) => ({ notePath, target: MigrationBackup.pathFor(recordId, notePath) }));
		for (const { notePath, target } of targets) {
			if (await this.store.exists(target)) continue;
			await this.store.write(target, await this.reader.read(notePath));
		}
	}
}
