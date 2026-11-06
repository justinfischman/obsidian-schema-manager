import type { Notifier } from '../../src/ports/Notifier';

export class RecordingNotifier implements Notifier {
	readonly infos: string[] = [];
	readonly errors: string[] = [];

	info(message: string): void {
		this.infos.push(message);
	}

	error(message: string): void {
		this.errors.push(message);
	}
}
