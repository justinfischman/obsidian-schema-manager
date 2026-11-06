import { builtinModules } from 'node:module';
import { copyFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig, type Plugin } from 'vite';

// Set SCHEMA_MANAGER_VAULT_DIR to a vault's plugin folder to copy the build there after each build.
function copyToVault(): Plugin {
	return {
		name: 'copy-to-vault',
		closeBundle() {
			const dir = process.env.SCHEMA_MANAGER_VAULT_DIR;
			if (!dir) return;
			mkdirSync(dir, { recursive: true });
			for (const file of ['main.js', 'manifest.json', 'styles.css']) {
				copyFileSync(file, join(dir, file));
			}
		},
	};
}

export default defineConfig(({ mode }) => ({
	build: {
		lib: {
			entry: 'src/main.ts',
			formats: ['cjs'],
			fileName: () => 'main.js',
		},
		outDir: '.',
		emptyOutDir: false,
		sourcemap: mode === 'production' ? false : 'inline',
		minify: mode === 'production',
		target: 'es2021',
		rollupOptions: {
			external: [
				'obsidian',
				'electron',
				/^@codemirror\/.*/,
				/^@lezer\/.*/,
				...builtinModules,
				...builtinModules.map((m) => `node:${m}`),
			],
			output: { exports: 'default' },
		},
	},
	plugins: [copyToVault()],
}));
