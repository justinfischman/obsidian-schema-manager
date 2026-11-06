import type { ChangeSuppressor } from '../ports/ChangeSuppressor';

/** Counts open `suppress` calls so nested and concurrent work keeps listeners muted until all finish. */
export class FlagChangeSuppressor implements ChangeSuppressor {
	private depth = 0;

	get active(): boolean {
		return this.depth > 0;
	}

	async suppress<T>(work: () => Promise<T>): Promise<T> {
		this.depth += 1;
		try {
			return await work();
		} finally {
			this.depth -= 1;
		}
	}
}
