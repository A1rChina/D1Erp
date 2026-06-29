import { erpModules } from "$lib/erp/modules";

export const AUTH_COOKIE = "d1_operator";

export const permissionActions = ["view", "create", "update", "approve", "delete"] as const;

export type PermissionAction = (typeof permissionActions)[number];

export type ModulePermission = Record<PermissionAction, boolean>;

export type RolePermission = {
	moduleSlug: string;
	moduleTitle: string;
	permissions: ModulePermission;
};

export type Role = {
	id: string;
	name: string;
	description: string;
	scope: string;
	permissions: RolePermission[];
};

export type AuthUser = {
	id: string;
	username: string;
	password: string;
	name: string;
	department: string;
	roleId: string;
	status: "active" | "pending" | "disabled";
	lastLogin: string;
};

function buildPermissions(
	allowedModules: string[],
	actions: Partial<Record<PermissionAction, boolean>>,
): RolePermission[] {
	const allowed = new Set(allowedModules);
	return erpModules.map((module) => ({
		moduleSlug: module.slug,
		moduleTitle: module.title,
		permissions: Object.fromEntries(
			permissionActions.map((action) => [
				action,
				allowed.has(module.slug) && Boolean(actions[action]),
			]),
		) as ModulePermission,
	}));
}

export const roles: Role[] = [
	{
		id: "admin",
		name: "系统管理员",
		description: "维护组织、角色、权限和系统配置。",
		scope: "全模块",
		permissions: buildPermissions(
			erpModules.map((module) => module.slug),
			{ view: true, create: true, update: true, approve: true, delete: true },
		),
	},
	{
		id: "planner",
		name: "计划员",
		description: "维护 forecast 需求池、生产计划和周计划执行。",
		scope: "需求中心",
		permissions: buildPermissions(
			["forecast-demand", "customer-orders", "production-plans", "weekly-execution"],
			{
				view: true,
				create: true,
				update: true,
				approve: true,
			},
		),
	},
	{
		id: "warehouse",
		name: "仓库执行",
		description: "处理收货、库存和销售出库等仓库动作。",
		scope: "仓库中心 / 执行中心",
		permissions: buildPermissions(
			["warehouse", "inventory", "sales-outbound", "purchase-inbound"],
			{
				view: true,
				create: true,
				update: true,
			},
		),
	},
	{
		id: "viewer",
		name: "只读访客",
		description: "查看运营数据和业务看板，不可写入。",
		scope: "全模块只读",
		permissions: buildPermissions(
			erpModules.map((module) => module.slug),
			{ view: true },
		),
	},
];

export const users: AuthUser[] = [
	{
		id: "u-admin",
		username: "admin",
		password: "admin123",
		name: "平台管理员",
		department: "信息化",
		roleId: "admin",
		status: "active",
		lastLogin: "今天 08:40",
	},
	{
		id: "u-planner",
		username: "planner",
		password: "plan123",
		name: "计划主管",
		department: "计划部",
		roleId: "planner",
		status: "active",
		lastLogin: "昨天 18:12",
	},
	{
		id: "u-warehouse",
		username: "warehouse",
		password: "wh123",
		name: "仓库班长",
		department: "仓储部",
		roleId: "warehouse",
		status: "active",
		lastLogin: "今天 09:16",
	},
];

export function verifyCredentials(username: string, password: string) {
	return users.find(
		(user) =>
			user.status === "active" &&
			user.username === username.trim() &&
			user.password === password,
	);
}

export function getUserFromCookie(userId: string | undefined) {
	const user = users.find((item) => item.id === userId);
	if (!user) return null;

	const role = roles.find((item) => item.id === user.roleId);
	if (!role) return null;

	return {
		id: user.id,
		name: user.name,
		roleId: role.id,
		roleName: role.name,
		department: user.department,
	};
}

export function getRoleById(roleId: string) {
	return roles.find((role) => role.id === roleId);
}
