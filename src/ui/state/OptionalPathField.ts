import { filePathProblem } from '../../services/safePaths';

/** An optional vault file path being edited, such as a type's base or template path. Blank means unset. */
export class OptionalPathField {
	private current: string;

	/** `label` starts the problem message, for example "The base path". */
	constructor(
		initial: string | undefined,
		private readonly label: string,
	) {
		this.current = initial?.trim() ?? '';
	}

	/** The text shown in the input. */
	get text(): string {
		return this.current;
	}

	/** The path to store, or undefined when blank. */
	get value(): string | undefined {
		return this.current === '' ? undefined : this.current;
	}

	set(text: string): void {
		this.current = text.trim();
	}

	/** A message when the path cannot be used, otherwise undefined. A blank path is fine. */
	problem(): string | undefined {
		if (this.current === '') return undefined;
		const unsafe = filePathProblem(this.current);
		return unsafe === null ? undefined : `${this.label} ${unsafe}`;
	}
}
