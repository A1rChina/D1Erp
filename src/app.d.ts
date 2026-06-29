/// <reference types="@cloudflare/workers-types" />

declare global {
	namespace App {
		// interface Error {}
		interface Locals {
			db: Record<string, D1Database>;
			user: {
				id: string;
				name: string;
				roleId: string;
				roleName: string;
				department: string;
			} | null;
		}
		// interface PageData {}
		interface Platform {
			env: {
				SHOW_INTERNAL_TABLES?: string;
				OPENAI_API_KEY?: string;
				AI?: unknown;
				AUTH_COOKIE_SECURE?: string;
			} & Record<string, Fetcher | string>;
		}
	}
}

export {};
