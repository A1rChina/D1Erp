<script lang="ts">
	import Icon from "@iconify/svelte";
	import { browser } from "$app/environment";
	import { goto, preloadData } from "$app/navigation";
	import { page } from "$app/stores";
	import { erpSections } from "$lib/erp/modules";
	import { get } from "$lib/storage";
	import { onMount } from "svelte";
	import { locale, t } from "svelte-i18n";
	import { writable } from "svelte/store";
	import { themeChange } from "theme-change";
	import "../app.css";
	import type { LayoutData } from "./$types";

	export let data: LayoutData;

	let lang = writable<string | null | undefined>(undefined);

	const quickLinks = [
		{ title: "Forecast需求池", href: "/forecast-demand", icon: "mdi:database-clock-outline" },
		{ title: "收货日历", href: "/warehouse", icon: "mdi:calendar-check" },
		{ title: "库存台账", href: "/inventory", icon: "mdi:warehouse" },
		{ title: "权限", href: "/permissions", icon: "mdi:shield-account-outline" },
	];

	onMount(() => {
		themeChange(false);
		lang = get("lang", {
			default_value: window.navigator.language,
			ttl: 30 * 24 * 60 * 60 * 1000,
		});
		lang.subscribe((value) => {
			if (value) {
				locale.set(value);
			}
		});
	});

	function preload() {
		const database = $page.params.database || "";
		if (database) {
			if (data.dbms.length > 1) {
				preloadData(`/db/${database === data.dbms[0] ? data.dbms[1] : data.dbms[0]}`);
			}
		} else if (data.dbms[0]) {
			preloadData(`/db/${data.dbms[0]}`);
		}
	}

	function changeDatabase(event: Event) {
		if (!browser) return;
		const value = (event.currentTarget as HTMLSelectElement).value;
		if (value) {
			goto(`/db/${value}`);
		}
	}

	function isActivePath(href: string) {
		return $page.url.pathname === href || $page.url.pathname.startsWith(`${href}/`);
	}

	function sectionIsActive(sectionKey: string) {
		return erpSections
			.find((section) => section.key === sectionKey)
			?.modules.some((module) => isActivePath(`/${module.slug}`));
	}
</script>

<div class="flex h-full w-full flex-col">
	{#if $page.url.pathname !== "/login"}
		<header class="border-base-300 bg-base-100/95 sticky top-0 z-30 border-b backdrop-blur">
			<div class="mx-auto flex min-h-16 w-full items-center gap-3 px-4 lg:px-6">
				<div class="flex min-w-0 flex-1 items-center gap-3">
					<div class="dropdown lg:hidden">
						<button
							class="btn btn-square btn-ghost btn-sm"
							tabindex="0"
							type="button"
							aria-label="打开导航"
						>
							<Icon icon="mdi:menu" class="text-xl" />
						</button>
						<div
							class="dropdown-content bg-base-100 border-base-300 z-30 mt-3 max-h-[calc(100vh-5rem)] w-[min(92vw,24rem)] overflow-y-auto rounded-lg border p-3 shadow-xl"
						>
							<div class="mb-3 flex items-center gap-3 px-1">
								<div class="bg-primary text-primary-content grid size-9 place-items-center rounded-lg">
									<Icon icon="mdi:view-dashboard-outline" class="text-xl" />
								</div>
								<div>
									<div class="font-black leading-tight">运营驾驶舱</div>
									<div class="text-base-content/55 text-xs">ERP 工作台导航</div>
								</div>
							</div>

							<div class="space-y-3">
								{#each erpSections as section}
									<section>
										<div class="text-base-content/55 mb-2 flex items-center gap-2 px-2 text-xs font-bold">
											<Icon icon={section.icon} class="text-base" />
											<span>{section.title}</span>
										</div>
										<div class="space-y-1">
											{#each section.modules as module}
												<a
													class={`hover:bg-base-200 flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition ${isActivePath(`/${module.slug}`) ? "bg-primary text-primary-content hover:bg-primary" : ""}`}
													href="/{module.slug}"
												>
													<Icon icon={module.icon} class="shrink-0 text-lg" />
													<span class="min-w-0 flex-1 truncate font-semibold">{module.title}</span>
													<span class="badge badge-sm">{module.status}</span>
												</a>
											{/each}
										</div>
									</section>
								{/each}
							</div>
						</div>
					</div>

					<a class="group flex min-w-0 items-center gap-3 rounded-lg pr-2" href="/">
						<div
							class="bg-primary text-primary-content grid size-10 shrink-0 place-items-center rounded-lg shadow-sm"
						>
							<Icon icon="mdi:view-dashboard-outline" class="text-2xl" />
						</div>
						<div class="min-w-0">
							<div class="truncate text-base font-black leading-tight">运营驾驶舱</div>
							<div class="text-base-content/55 hidden truncate text-xs md:block">D1 Manager ERP</div>
						</div>
					</a>

					<nav class="hidden min-w-0 items-center gap-1 lg:flex">
						<a
							class={`btn btn-sm rounded-lg px-3 ${isActivePath("/") && $page.url.pathname === "/" ? "btn-primary" : "btn-ghost"}`}
							href="/"
						>
							<Icon icon="mdi:home-variant-outline" class="text-lg" />
							总览
						</a>

						<div class="dropdown">
							<button
								class={`btn btn-sm rounded-lg px-3 ${erpSections.some((section) => sectionIsActive(section.key)) ? "btn-primary" : "btn-ghost"}`}
								tabindex="0"
								type="button"
							>
								<Icon icon="mdi:apps" class="text-lg" />
								业务中心
								<Icon icon="mdi:chevron-down" class="text-base opacity-70" />
							</button>
							<div
								class="dropdown-content bg-base-100 border-base-300 z-30 mt-3 w-[50rem] rounded-lg border p-4 shadow-xl"
							>
								<div class="mb-3 flex items-center justify-between gap-4 px-1">
									<div>
										<div class="text-sm font-black">业务中心</div>
										<div class="text-base-content/55 text-xs">按业务域进入流程、主数据和分析页面</div>
									</div>
									<span class="badge badge-ghost">{erpSections.length} 个中心</span>
								</div>
								<div class="grid grid-cols-2 gap-3 xl:grid-cols-3">
									{#each erpSections as section}
										<section class="border-base-300 rounded-lg border p-3">
											<div class="mb-3 flex items-start gap-2">
												<div class="bg-base-200 grid size-8 shrink-0 place-items-center rounded-lg">
													<Icon icon={section.icon} class="text-primary text-lg" />
												</div>
												<div class="min-w-0">
													<div class="font-bold leading-tight">{section.title}</div>
													<div class="text-base-content/55 line-clamp-2 text-xs leading-5">
														{section.description}
													</div>
												</div>
											</div>
											<div class="space-y-1">
												{#each section.modules as module}
													<a
														class={`hover:bg-base-200 flex items-center gap-2 rounded-md px-2 py-1.5 text-sm transition ${isActivePath(`/${module.slug}`) ? "bg-primary text-primary-content hover:bg-primary" : ""}`}
														href="/{module.slug}"
													>
														<Icon icon={module.icon} class="shrink-0 text-base" />
														<span class="min-w-0 flex-1 truncate font-semibold">{module.title}</span>
													</a>
												{/each}
											</div>
										</section>
									{/each}
								</div>
							</div>
						</div>

						<div class="border-base-300 mx-2 h-6 border-l"></div>

						{#each quickLinks as link}
							<a
								class={`btn btn-sm rounded-lg px-3 ${isActivePath(link.href) ? "btn-primary" : "btn-ghost"}`}
								href={link.href}
							>
								<Icon icon={link.icon} class="text-lg" />
								<span>{link.title}</span>
							</a>
						{/each}
					</nav>
				</div>

				<div class="flex shrink-0 items-center gap-2">
					{#if data.dbms.length > 1}
						<select
							class="select select-bordered select-sm hidden w-44 rounded-lg md:block"
							value={$page.params.database || ""}
							on:click={preload}
							on:change={changeDatabase}
						>
							<option value="" disabled selected>{$t("select-database")}</option>
							{#each data.dbms as db}
								<option value={db}>{db}</option>
							{/each}
						</select>
					{:else if data.dbms[0]}
						<a
							class={`btn btn-sm hidden rounded-lg md:inline-flex ${$page.url.pathname.startsWith("/db/") ? "btn-primary" : "btn-outline"}`}
							href="/db/{data.dbms[0]}"
						>
							<Icon icon="mdi:database-outline" class="text-lg" />
							数据库
						</a>
					{/if}

					{#if data.currentUser}
						<div class="dropdown dropdown-end">
							<button class="btn btn-ghost btn-sm rounded-lg px-2" tabindex="0" type="button">
								<div class="bg-base-200 grid size-8 place-items-center rounded-lg">
									<Icon icon="mdi:account-outline" class="text-lg" />
								</div>
								<span class="hidden max-w-24 truncate md:inline">{data.currentUser.name}</span>
								<span class="badge badge-primary badge-sm hidden sm:inline-flex">
									{data.currentUser.roleName}
								</span>
								<Icon icon="mdi:chevron-down" class="hidden text-base opacity-60 sm:block" />
							</button>
							<ul
								class="menu dropdown-content bg-base-100 border-base-300 z-30 mt-3 w-56 rounded-lg border p-2 shadow-xl"
							>
								<li class="menu-title">{data.currentUser.department}</li>
								<li>
									<a href="/permissions">
										<Icon icon="mdi:shield-account-outline" />
										权限管理
									</a>
								</li>
								<li>
									<a href="/logout">
										<Icon icon="mdi:logout" />
										退出登录
									</a>
								</li>
							</ul>
						</div>
					{:else}
						<a class="btn btn-primary btn-sm rounded-lg" href="/login">登录</a>
					{/if}
				</div>
			</div>
		</header>
	{/if}
	<div class="w-full flex-1 overflow-y-auto">
		<slot />
	</div>
</div>
