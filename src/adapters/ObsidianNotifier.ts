import { Notice } from 'obsidian';
import type { Notifier } from '../ports/Notifier';

export const INFO_TIMEOUT_MS = 5000;
export const ERROR_TIMEOUT_MS = 10000;

export class ObsidianNotifier implements Notifier {
	info(message: string): void {
		new Notice(message, INFO_TIMEOUT_MS);
	}

	error(message: string): void {
		new Notice(message, ERROR_TIMEOUT_MS);
	}
}
