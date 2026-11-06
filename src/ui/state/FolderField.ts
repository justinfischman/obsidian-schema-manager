import { folderProblem } from '../../services/safePaths';
import { folderOverlapProblem } from '../../services/TypeIdentityCheck';

export interface FolderNeighbour {
	readonly name: string;
	readonly folder: string;
}

/** The folder being edited for one entity type, checked against the safe-path rules and the other types' folders. */
export class FolderField {
	private current: string;

	/** `others` are the folders of every other entity type. */
	constructor(
		initial: string,
		private readonly others: readonly FolderNeighbour[],
	) {
		this.current = initial;
	}

	get value(): string {
		return this.current;
	}

	set(value: string): void {
		this.current = value.trim();
	}

	/** A message when the folder cannot be used, otherwise undefined. */
	problem(): string | undefined {
		const unsafe = folderProblem(this.current);
		if (unsafe !== null) return `The folder ${unsafe}`;
		return folderOverlapProblem(this.current, this.others);
	}
}
