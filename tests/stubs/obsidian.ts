// Minimal runtime stand-in for the `obsidian` package, which ships types only.
export class Plugin {}
export class Notice {
	constructor(readonly text: string) {}
}
