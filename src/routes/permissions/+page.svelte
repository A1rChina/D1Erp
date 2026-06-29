<script lang="ts">
	import Icon from "@iconify/svelte";
	import type { PageData } from "./$types";

	export let data: PageData;

	const actionLabels = {
		view: "查看",
		create: "新增",
		update: "编辑",
		approve: "审批",
		delete: "删除",
	};

	let roles = data.roles.map((role) => ({
		...role,
		permissions: role.permissions.map((item) => ({
			...item,
			permissions: { ...item.permissions },
		})),
	}));
	let selectedRoleId = roles[0]?.id ?? "";
	let selectedUserId = data.users[0]?.id ?? "";

	$: selectedRole = roles.find((role) => role.id === selectedRoleId) ?? roles[0];
	$: selectedUser = data.users.find((user) => user.id === selectedUserId) ?? data.users[0];
	$: selectedRoleUsers = data.users.filter((user) => user.roleId === selectedRole?.id);
	$: enabledCount =
		selectedRole?.permissions.reduce(
			(total, item) => total + Object.values(item.permissions).filter(Boolean).length,
			0,
		) ?? 0;

	function togglePermission(moduleSlug: string, action: keyof typeof actionLabels) {
		roles = roles.map((role) => {
			if (role.id !== selectedRoleId) return role;
			return {
				...role,
				permissions: role.permissions.map((item) => {
					if (item.moduleSlug !== moduleSlug) return item;
					return {
						...item,
						permissions: {
							...item.permissions,
							[action]: !item.permissions[action],
						},
					};
				}),
			};
		});
	}
</script>

<svelte:head>
	<title>权限管理 | 运营驾驶舱</title>
</svelte:head>

<div class="min-h-full bg-base-200/50">
	<section class="border-base-300 bg-base-100 border-b">
		<div class="mx-auto flex max-w-7xl flex-col gap-4 px-6 py-5 lg:flex-row lg:items-end lg:justify-between">
			<div>
				<div class=" flex items-center gap-3">
					<div class="rounded-lg bg-primary/10 p-3 text-primary">
						<Icon icon="mdi:shield-account-outline" class="text-2xl" />
					</div>
					<div>
						<h1 class="text-3xl font-black tracking-normal">权限管理</h1>
						<p class="text-base-content/65 mt-1 text-sm">
							按角色维护业务模块和动作权限，并查看用户归属与最近登录状态。
						</p>
					</div>
				</div>
			</div>

			<div class="flex flex-wrap gap-2">
				<button class="btn btn-primary btn-sm" type="button">
					<Icon icon="mdi:account-plus-outline" class="text-lg" />
					新增用户
				</button>
				<button class="btn btn-outline btn-sm" type="button">
					<Icon icon="mdi:shield-plus-outline" class="text-lg" />
					新增角色
				</button>
			</div>
		</div>
	</section>

	<main class="mx-auto grid max-w-7xl gap-6 px-6 py-6 xl:grid-cols-[300px_minmax(0,1fr)]">
		<aside class="space-y-4">
			<section class="border-base-300 bg-base-100 border">
				<div class="border-base-300 border-b px-5 py-4">
					<h2 class="text-lg font-bold">角色</h2>
					<p class="text-base-content/60 text-xs">选择角色后维护权限矩阵。</p>
				</div>
				<div class="space-y-2 p-4">
					{#each roles as role}
						<button
							class={`w-full border p-4 text-left transition ${
								selectedRoleId === role.id
									? "border-primary bg-primary text-primary-content"
									: "border-base-300 hover:border-primary bg-base-100"
							}`}
							type="button"
							on:click={() => (selectedRoleId = role.id)}
						>
							<div class="flex items-center justify-between gap-3">
								<span class="font-bold">{role.name}</span>
								<span class={`badge badge-sm ${selectedRoleId === role.id ? "badge-neutral" : "badge-ghost"}`}>
									{role.enabledCount}
								</span>
							</div>
							<p class="mt-2 line-clamp-2 text-xs opacity-75">{role.description}</p>
						</button>
					{/each}
				</div>
			</section>

			<section class="border-base-300 bg-base-100 border">
				<div class="border-base-300 border-b px-5 py-4">
					<h2 class="text-lg font-bold">用户</h2>
					<p class="text-base-content/60 text-xs">当前使用内置示例账号。</p>
				</div>
				<div class="divide-base-300 divide-y">
					{#each data.users as user}
						<button
							class={`flex w-full items-center justify-between gap-3 px-5 py-3 text-left text-sm ${
								selectedUserId === user.id ? "bg-base-200" : "hover:bg-base-200/70"
							}`}
							type="button"
							on:click={() => (selectedUserId = user.id)}
						>
							<span>
								<span class="block font-semibold">{user.name}</span>
								<span class="text-base-content/55 text-xs">{user.department}</span>
							</span>
							<span class="badge badge-outline badge-sm">{user.roleName}</span>
						</button>
					{/each}
				</div>
			</section>
		</aside>

		<section class="min-w-0 space-y-6">
			<div class="grid gap-3 md:grid-cols-4">
				<div class="border-base-300 bg-base-100 border p-4">
					<div class="text-base-content/60 text-xs font-semibold">当前角色</div>
					<div class="mt-2 text-xl font-black">{selectedRole?.name}</div>
				</div>
				<div class="border-base-300 bg-base-100 border p-4">
					<div class="text-base-content/60 text-xs font-semibold">角色范围</div>
					<div class="mt-2 text-xl font-black">{selectedRole?.scope}</div>
				</div>
				<div class="border-base-300 bg-base-100 border p-4">
					<div class="text-base-content/60 text-xs font-semibold">已启用动作</div>
					<div class="text-primary mt-2 text-xl font-black">{enabledCount}</div>
				</div>
				<div class="border-base-300 bg-base-100 border p-4">
					<div class="text-base-content/60 text-xs font-semibold">绑定用户</div>
					<div class="text-secondary mt-2 text-xl font-black">{selectedRoleUsers.length}</div>
				</div>
			</div>

			<section class="border-base-300 bg-base-100 border">
				<div class="border-base-300 flex flex-col gap-3 border-b px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
					<div>
						<h2 class="text-lg font-bold">模块权限矩阵</h2>
						<p class="text-base-content/60 text-xs">点击开关即可调整当前角色的模块动作权限。</p>
					</div>
					<div class="join">
						<button class="btn join-item btn-outline btn-sm" type="button">
							<Icon icon="mdi:content-save-outline" class="text-lg" />
							保存草稿
						</button>
						<button class="btn join-item btn-primary btn-sm" type="button">
							<Icon icon="mdi:check-decagram-outline" class="text-lg" />
							发布权限
						</button>
					</div>
				</div>

				<div class="overflow-x-auto">
					<table class="table table-zebra table-sm">
						<thead>
							<tr>
								<th class="min-w-56">业务模块</th>
								{#each data.permissionActions as action}
									<th class="w-24 text-center">{actionLabels[action]}</th>
								{/each}
							</tr>
						</thead>
						<tbody>
							{#each selectedRole?.permissions ?? [] as item}
								<tr>
									<td>
										<div class="font-semibold">{item.moduleTitle}</div>
										<div class="text-base-content/45 text-xs">{item.moduleSlug}</div>
									</td>
									{#each data.permissionActions as action}
										<td class="text-center">
											<input
												class="toggle toggle-primary toggle-sm"
												type="checkbox"
												checked={item.permissions[action]}
												aria-label={`${item.moduleTitle}${actionLabels[action]}`}
												on:change={() => togglePermission(item.moduleSlug, action)}
											/>
										</td>
									{/each}
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
			</section>

			<div class="grid gap-6 lg:grid-cols-[1fr_360px]">
				<section class="border-base-300 bg-base-100 border">
					<div class="border-base-300 border-b px-5 py-4">
						<h2 class="text-lg font-bold">用户详情</h2>
						<p class="text-base-content/60 text-xs">用于核对岗位、角色和启用状态。</p>
					</div>
					{#if selectedUser}
						<div class="grid gap-4 p-5 md:grid-cols-2">
							<div>
								<div class="text-base-content/55 text-xs font-semibold">姓名</div>
								<div class="mt-1 font-bold">{selectedUser.name}</div>
							</div>
							<div>
								<div class="text-base-content/55 text-xs font-semibold">账号</div>
								<div class="mt-1 font-bold">{selectedUser.username}</div>
							</div>
							<div>
								<div class="text-base-content/55 text-xs font-semibold">部门</div>
								<div class="mt-1 font-bold">{selectedUser.department}</div>
							</div>
							<div>
								<div class="text-base-content/55 text-xs font-semibold">最近登录</div>
								<div class="mt-1 font-bold">{selectedUser.lastLogin}</div>
							</div>
						</div>
					{/if}
				</section>

				<section class="border-base-300 bg-base-100 border">
					<div class="border-base-300 border-b px-5 py-4">
						<h2 class="text-lg font-bold">权限策略</h2>
						<p class="text-base-content/60 text-xs">落库前的策略预留位。</p>
					</div>
					<div class="space-y-3 p-5">
						<div class="flex items-center justify-between gap-3">
							<span class="text-sm font-semibold">菜单可见性</span>
							<input class="toggle toggle-primary toggle-sm" type="checkbox" checked />
						</div>
						<div class="flex items-center justify-between gap-3">
							<span class="text-sm font-semibold">动作按钮控制</span>
							<input class="toggle toggle-primary toggle-sm" type="checkbox" checked />
						</div>
						<div class="flex items-center justify-between gap-3">
							<span class="text-sm font-semibold">数据范围过滤</span>
							<input class="toggle toggle-primary toggle-sm" type="checkbox" />
						</div>
						<div class="bg-base-200/70 p-4 text-xs leading-6 text-base-content/65">
							下一步可将角色、用户、权限矩阵迁移到 D1 表，并在 hooks 与 API 层统一校验。
						</div>
					</div>
				</section>
			</div>
		</section>
	</main>
</div>
