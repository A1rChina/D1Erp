import { extend } from "$lib/log";
import { AUTH_COOKIE, getUserFromCookie } from "$lib/server/auth";
import { DBMS } from "$lib/server/db/dbms";
import { redirect, type Handle, type HandleServerError } from "@sveltejs/kit";
import { locale, waitLocale } from "svelte-i18n";

const PUBLIC_PAGE_PATHS = new Set(["/login", "/logout"]);
const PUBLIC_PATH_PREFIXES = ["/_app/", "/favicon.png", "/api/"];

export const handle: Handle = async ({ event, resolve }) => {
	const lang = event.request.headers.get("accept-language")?.split(",")[0] || "en";
	locale.set(lang);
	await waitLocale(lang);

	event.locals.db = DBMS(event.platform?.env || {});
	event.locals.user = getUserFromCookie(event.cookies.get(AUTH_COOKIE));

	const isPublicPage = PUBLIC_PAGE_PATHS.has(event.url.pathname);
	const isPublicPath = PUBLIC_PATH_PREFIXES.some((prefix) =>
		event.url.pathname.startsWith(prefix),
	);
	if (!event.locals.user && !isPublicPage && !isPublicPath) {
		redirect(303, "/login");
	}

	const result = await resolve(event);
	return result;
};

const elog = extend("server-error");
elog.enabled = true;

export const handleError: HandleServerError = async ({ error }) => {
	elog(error);

	if (error instanceof Error && error.message.startsWith("D1_")) {
		return {
			code: 400,
			message: error.message,
		};
	}

	return {
		code: 500,
		message: "Internal Server Error",
	};
};
