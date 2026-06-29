<script lang="ts">
	import Icon from "@iconify/svelte";
	import { t } from "svelte-i18n";
	import { erpModules, erpSections } from "$lib/erp/modules";
	import type { PageData } from "./$types";

	export let data: PageData;

	const primaryDb = data.dbms[0] ?? "default";

	const cockpitStats = [
		{ label: "业务中心", value: erpSections.length, icon: "mdi:apps", tone: "text-primary" },
		{ label: "页面路由", value: erpModules.length, icon: "mdi:routes", tone: "text-secondary" },
		{ label: "数据源", value: data.dbms.length, icon: "mdi:database-outline", tone: "text-success" },
		{ label: "异常监控", value: 3, icon: "mdi:alert-decagram-outline", tone: "text-warning" },
	];

	const activeTasks = [
		{ label: "统一业务路由", status: "已建立", tone: "badge-primary" },
		{ label: "首页左右分栏", status: "已建立", tone: "badge-secondary" },
		{ label: "业务数据接入", status: "待接入", tone: "badge-outline" },
	];
</script>

<svelte:head>
	<title>驾驶舱 | {$t("d1-manager.name")}</title>
</svelte:head>

<div class="min-h-full bg-base-200/50">
	<main class="mx-auto max-w-7xl px-4 py-6 md:px-6 md:py-8 flex flex-col gap-6">
		<!-- Welcome Banner Header Card -->
		<div class="relative overflow-hidden rounded-3xl border border-base-300 bg-base-100 p-6 md:p-8 shadow-sm">
			<!-- Visual decoration blobs for rich aesthetics -->
			<div class="absolute -right-24 -top-24 size-64 rounded-full bg-primary/10 blur-3xl"></div>
			<div class="absolute -bottom-24 right-32 size-64 rounded-full bg-accent/10 blur-3xl"></div>

			<div class="relative flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
				<div class="max-w-3xl">
					<div class="flex items-center gap-2">
						<span class="badge badge-primary badge-sm font-semibold">ERP Cockpit</span>
						<span class="text-base-content/60 text-xs font-semibold">企业级智能运营平台</span>
					</div>
					<h1 class="mt-3 text-3xl font-black tracking-tight md:text-4xl bg-gradient-to-r from-primary via-secondary to-accent bg-clip-text text-transparent">
						运营数据驾驶舱
					</h1>
					<p class="text-base-content/75 mt-3 text-sm leading-relaxed">
						你好，{data.currentUser?.name || "管理员"}。欢迎使用 D1 Manager 运营驾驶舱。当前中心基于 SQLite/D1 提供多维数据库维护、主数据核对、需求池下推以及全链条的生产执行追踪能力。
					</p>
				</div>

				<div class="flex flex-wrap gap-2.5 shrink-0">
					<a class="btn btn-primary shadow-sm hover:scale-[1.02] active:scale-[0.98] transition-transform" href="/forecast-demand">
						<Icon icon="mdi:database-clock-outline" class="text-lg" />
						Forecast需求池
					</a>
					<a class="btn btn-outline hover:scale-[1.02] active:scale-[0.98] transition-transform" href="/db/{primaryDb}">
						<Icon icon="mdi:database-outline" class="text-lg" />
						数据库管理
					</a>
					<a class="btn btn-ghost hover:bg-base-200 border border-base-300 hover:scale-[1.02] active:scale-[0.98] transition-transform" href="/db/{primaryDb}/grid">
						<Icon icon="mdi:table-large" class="text-lg" />
						多维表格
					</a>
				</div>
			</div>
		</div>

		<!-- Stat Grid -->
		<div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
			{#each cockpitStats as stat}
				<div class="group relative overflow-hidden rounded-2xl border border-base-300 bg-base-100 p-5 shadow-sm transition-all duration-300 hover:-translate-y-0.5 hover:shadow-md">
					<div class="absolute inset-0 -z-10 bg-gradient-to-br from-transparent to-base-200/40 opacity-0 group-hover:opacity-100 transition-opacity"></div>
					<div class="flex items-center justify-between">
						<span class="text-base-content/60 text-xs font-bold uppercase tracking-wider">{stat.label}</span>
						<div class="bg-base-200 group-hover:bg-primary/10 rounded-xl p-2 transition-colors">
							<Icon icon={stat.icon} class="text-xl transition-transform group-hover:scale-110 {stat.tone}" />
						</div>
					</div>
					<div class="mt-4 flex items-baseline gap-2">
						<span class="text-3xl font-black tracking-tight {stat.tone}">{stat.value}</span>
						<span class="text-base-content/40 text-xs font-medium">
							{#if stat.label === '业务中心'}个业务域
							{:else if stat.label === '页面路由'}个组件页面
							{:else if stat.label === '数据源'}个活动数据库
							{:else if stat.label === '异常监控'}项待排查
							{/if}
						</span>
					</div>
					<div class="mt-3 flex items-center gap-1.5 text-xs text-success font-medium">
						<Icon icon="mdi:check-circle-outline" class="text-sm" />
						<span>系统监控就绪</span>
					</div>
				</div>
			{/each}
		</div>

		<!-- Workspaces Shortcuts Workbench Grid -->
		<section class="rounded-3xl border border-base-300 bg-base-100 shadow-sm overflow-hidden">
			<div class="border-b border-base-300 bg-base-50/50 px-6 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
				<div>
					<h2 class="text-lg font-bold tracking-tight">业务中心工作台</h2>
					<p class="text-base-content/60 text-xs">按核心业务流直达各流程控制与数据表单页面</p>
				</div>
				<span class="badge badge-ghost self-start sm:self-auto font-mono text-xs">{erpModules.length} 个功能路由</span>
			</div>

			<div class="p-6 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
				{#each erpSections as section}
					<div class="flex flex-col rounded-2xl border border-base-200 bg-base-50/40 p-5 transition-all duration-300 hover:border-primary/20 hover:bg-base-100 hover:shadow-sm">
						<div class="flex items-center gap-3">
							<div class="bg-primary/10 text-primary rounded-xl p-2.5">
								<Icon icon={section.icon} class="text-xl" />
							</div>
							<div>
								<h3 class="font-bold text-sm tracking-tight">{section.title}</h3>
								<span class="text-base-content/50 text-[10px] uppercase font-semibold">Section {section.key}</span>
							</div>
						</div>
						<p class="text-base-content/60 mt-3 text-xs leading-relaxed min-h-[2.5rem]">
							{section.description}
						</p>
						<div class="mt-4 flex-1 space-y-1.5">
							{#each section.modules as module}
								<a
									class="group/item flex items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-semibold hover:bg-base-200/70 transition-colors"
									href="/{module.slug}"
								>
									<span class="flex items-center gap-2 min-w-0">
										<Icon icon={module.icon} class="text-base-content/40 group-hover/item:text-primary transition-colors shrink-0 text-base" />
										<span class="truncate group-hover/item:text-primary transition-colors">{module.title}</span>
									</span>
									<span class="flex items-center gap-1 shrink-0">
										{#if module.status === '已建'}
											<span class="badge badge-success badge-xs opacity-75 font-normal scale-90">已建</span>
										{:else if module.status === '框架已建'}
											<span class="badge badge-info badge-xs opacity-75 font-normal scale-90">框架</span>
										{:else}
											<span class="badge badge-ghost badge-outline badge-xs opacity-50 font-normal scale-90 font-mono">规划</span>
										{/if}
										<Icon icon="mdi:chevron-right" class="text-base-content/30 group-hover/item:translate-x-0.5 transition-transform" />
									</span>
								</a>
							{/each}
						</div>
					</div>
				{/each}
			</div>
		</section>

		<!-- Monitoring Dashboard and Audit Log Grid -->
		<div class="grid gap-6 lg:grid-cols-2">
			<!-- Left: Data Source & Flow Chart -->
			<div class="flex flex-col gap-6">
				<!-- Databases Resource -->
				<div class="rounded-3xl border border-base-300 bg-base-100 p-5 md:p-6 shadow-sm">
					<h3 class="text-sm font-bold flex items-center gap-2 mb-4">
						<Icon icon="mdi:database-outline" class="text-primary text-lg" />
						活动数据库资源
					</h3>
					<div class="space-y-3">
						{#if data.dbms.length > 0}
							{#each data.dbms as db}
								<div class="flex items-center justify-between rounded-2xl border border-base-200 bg-base-50/30 p-4 shadow-xs hover:border-primary/20 transition-all">
									<div class="min-w-0 flex items-center gap-3">
										<div class="bg-success/10 text-success rounded-xl p-2.5 shrink-0">
											<Icon icon="mdi:database" class="text-lg" />
										</div>
										<div class="min-w-0">
											<div class="truncate font-bold text-xs">{db}</div>
											<div class="text-base-content/40 text-[10px] font-mono uppercase">Cloudflare D1 SQL</div>
										</div>
									</div>
									<div class="flex gap-2">
										<a class="btn btn-outline btn-xs rounded-lg px-2.5 py-1" href="/db/{db}">Schema管理</a>
										<a class="btn btn-primary btn-xs rounded-lg px-2.5 py-1" href="/db/{db}/grid">多维表格</a>
									</div>
								</div>
							{/each}
						{:else}
							<div class="rounded-2xl border border-base-200 bg-base-200/50 p-6 text-center text-xs text-base-content/50">
								暂无已绑定的 D1 数据库
							</div>
						{/if}
					</div>
				</div>

				<!-- SVG Area Chart -->
				<div class="rounded-3xl border border-base-300 bg-base-100 p-5 md:p-6 shadow-sm">
					<div class="flex items-center justify-between mb-4">
						<h3 class="text-sm font-bold flex items-center gap-2">
							<Icon icon="mdi:chart-line" class="text-secondary text-lg" />
							业务操作活跃度趋势
						</h3>
						<span class="text-[10px] text-base-content/50 font-semibold font-mono">本周 API 请求频次</span>
					</div>
					<div class="w-full h-44 bg-base-50/40 rounded-2xl border border-base-200 p-3 relative flex flex-col justify-between overflow-hidden">
						<!-- SVG Drawing -->
						<svg class="w-full h-28" viewBox="0 0 500 120" preserveAspectRatio="none">
							<defs>
								<linearGradient id="chartGradient" x1="0" y1="0" x2="0" y2="1">
									<stop offset="0%" stop-color="var(--color-primary, #6366f1)" stop-opacity="0.2"/>
									<stop offset="100%" stop-color="var(--color-primary, #6366f1)" stop-opacity="0.0"/>
								</linearGradient>
								<linearGradient id="lineGradient" x1="0" y1="0" x2="1" y2="0">
									<stop offset="0%" stop-color="#6366f1" />
									<stop offset="50%" stop-color="#06b6d4" />
									<stop offset="100%" stop-color="#3b82f6" />
								</linearGradient>
							</defs>
							
							<!-- Grid Lines -->
							<line x1="0" y1="20" x2="500" y2="20" stroke="currentColor" class="text-base-content/5" stroke-dasharray="3"/>
							<line x1="0" y1="55" x2="500" y2="55" stroke="currentColor" class="text-base-content/5" stroke-dasharray="3"/>
							<line x1="0" y1="90" x2="500" y2="90" stroke="currentColor" class="text-base-content/5" stroke-dasharray="3"/>
							<line x1="0" y1="115" x2="500" y2="115" stroke="currentColor" class="text-base-content/10" />

							<!-- Area path under line -->
							<path d="M 0 115 L 0 90 Q 80 40 165 95 T 330 30 T 475 75 Q 490 80 500 85 L 500 115 Z" fill="url(#chartGradient)"/>

							<!-- Smooth line path -->
							<path d="M 0 90 Q 80 40 165 95 T 330 30 T 475 75 Q 490 80 500 85" fill="none" stroke="url(#lineGradient)" stroke-width="2.5" stroke-linecap="round"/>

							<!-- Highlighting Points -->
							<circle cx="165" cy="95" r="4.5" fill="#06b6d4" stroke="#ffffff" stroke-width="1.5"/>
							<circle cx="330" cy="30" r="4.5" fill="#3b82f6" stroke="#ffffff" stroke-width="1.5"/>
							<circle cx="330" cy="30" r="9" fill="#3b82f6" fill-opacity="0.35" class="animate-ping" style="transform-origin: 330px 30px;"/>
						</svg>
						<div class="flex justify-between px-1 text-[9px] text-base-content/50 font-semibold font-mono">
							<span>周一</span>
							<span>周二</span>
							<span>周三</span>
							<span>周四</span>
							<span>周五</span>
							<span>周六</span>
							<span>周日</span>
						</div>
					</div>
				</div>
			</div>

			<!-- Right: System Logs & Integration Progress -->
			<div class="flex flex-col gap-6">
				<!-- System Task List -->
				<div class="rounded-3xl border border-base-300 bg-base-100 p-5 md:p-6 shadow-sm">
					<h3 class="text-sm font-bold flex items-center gap-2 mb-4">
						<Icon icon="mdi:checkbox-marked-circle-outline" class="text-warning text-lg" />
						平台集成建设进度
					</h3>
					<div class="divide-y divide-base-200/60">
						{#each activeTasks as task}
							<div class="flex items-center justify-between py-3 text-xs">
								<span class="font-semibold text-base-content/85">{task.label}</span>
								<span class={`badge badge-sm font-medium ${task.tone}`}>{task.status}</span>
							</div>
						{/each}
					</div>
				</div>

				<!-- Live Audit Log Timeline -->
				<div class="rounded-3xl border border-base-300 bg-base-100 p-5 md:p-6 shadow-sm">
					<div class="flex items-center justify-between mb-4">
						<h3 class="text-sm font-bold flex items-center gap-2">
							<Icon icon="mdi:text-box-search-outline" class="text-info text-lg" />
							操作审计与实时动态
						</h3>
						<span class="badge badge-neutral badge-xs font-mono">Active</span>
					</div>
					
					<div class="space-y-4 pl-3.5 relative border-l border-base-300">
						<!-- Timeline Node 1 -->
						<div class="relative">
							<div class="absolute -left-[20px] top-1 size-2.5 rounded-full bg-success border-2 border-base-100"></div>
							<div class="flex flex-col gap-0.5">
								<div class="flex items-center justify-between gap-2">
									<span class="text-xs font-bold text-base-content/85">D1 数据库备份就绪</span>
									<span class="text-[9px] text-base-content/40 font-semibold font-mono">10:45</span>
								</div>
								<p class="text-[11px] text-base-content/50">已成功对 `default` 数据库进行快照同步。</p>
							</div>
						</div>
						<!-- Timeline Node 2 -->
						<div class="relative">
							<div class="absolute -left-[20px] top-1 size-2.5 rounded-full bg-info border-2 border-base-100"></div>
							<div class="flex flex-col gap-0.5">
								<div class="flex items-center justify-between gap-2">
									<span class="text-xs font-bold text-base-content/85">更新物料主数据</span>
									<span class="text-[9px] text-base-content/40 font-semibold font-mono">09:12</span>
								</div>
								<p class="text-[11px] text-base-content/50">管理员成功导入 12 项新产品 BOM 匹配规则。</p>
							</div>
						</div>
						<!-- Timeline Node 3 -->
						<div class="relative">
							<div class="absolute -left-[20px] top-1 size-2.5 rounded-full bg-warning border-2 border-base-100"></div>
							<div class="flex flex-col gap-0.5">
								<div class="flex items-center justify-between gap-2">
									<span class="text-xs font-bold text-base-content/85">质量管理中心警报</span>
									<span class="text-[9px] text-base-content/40 font-semibold font-mono">Yesterday</span>
								</div>
								<p class="text-[11px] text-base-content/50">Line 2 执行工序中发现 3 件外观划伤不良，已标记待跟进。</p>
							</div>
						</div>
					</div>
				</div>
			</div>
		</div>
	</main>
</div>
