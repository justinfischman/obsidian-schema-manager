/** Short messages shown to the user. */
export interface Notifier {
	info(message: string): void;
	error(message: string): void;
}
