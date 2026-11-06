import type { CommandContext } from './CommandContext';

const locks = new WeakMap<CommandContext, EditLock>();

/** One in-flight schema edit per context, shared by the edit and manage commands. */
export class EditLock {
	private busy = false;

	static for(context: CommandContext): EditLock {
		let lock = locks.get(context);
		if (!lock) {
			lock = new EditLock();
			locks.set(context, lock);
		}
		return lock;
	}

	/** Runs `work` unless another edit is open; returns false when it was refused. */
	async run(context: CommandContext, work: () => Promise<void>): Promise<boolean> {
		if (this.busy) {
			context.notifier.info('Another schema edit is in progress');
			return false;
		}
		this.busy = true;
		try {
			await work();
			return true;
		} finally {
			this.busy = false;
		}
	}
}
