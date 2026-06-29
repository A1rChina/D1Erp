import { AUTH_COOKIE } from "$lib/server/auth";
import { redirect, type RequestHandler } from "@sveltejs/kit";

export const GET: RequestHandler = ({ cookies }) => {
	cookies.delete(AUTH_COOKIE, { path: "/" });
	redirect(303, "/login");
};
