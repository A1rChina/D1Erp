<script lang="ts">
	import Icon from "@iconify/svelte";
	import { onMount } from "svelte";
	import { fade, slide } from "svelte/transition";
	import type { PageData } from "./$types";

	export let data: PageData;

	interface ProductionPlan {
		plan_code: string;
		forecast_code: string;
		execution_code: string;
		plan_qty: number;
		scheduled_date: string;
		equipment_code: string;
		equipment_name?: string;
		tooling_code: string;
		tooling_name?: string;
		material_code?: string;
		material_name?: string;
		status: string;
		deviation_reason?: string | null;
		adjustment_action?: string | null;
		adjusted_date?: string | null;
		closed_at?: string | null;
		created_at: string;
		plan_level?: string | null;
		parent_plan_code?: string | null;
		year_month?: string | null;
		year_week?: string | null;
		reported_qty?: number;
		defect_qty?: number;
	}

	let plans: ProductionPlan[] = [];
	let filteredPlans: ProductionPlan[] = [];
	let weeksList: string[] = [];
	let activeWeek = "";
	let isLoading = false;
	let activeView: "kanban" | "table" = "kanban";

	let toastMessage = "";
	let toastIsError = false;
	let toastTimeout: any;

	function showToast(msg: string, isError = false) {
		toastMessage = msg;
		toastIsError = isError;
		if (toastTimeout) clearTimeout(toastTimeout);
		toastTimeout = setTimeout(() => {
			toastMessage = "";
		}, 4000);
	}

	function getISOWeekString(dateStr: string): string {
		if (!dateStr) return "";
		const date = new Date(dateStr);
		if (isNaN(date.getTime())) return "";
		const target = new Date(date.valueOf());
		const dayNr = (date.getDay() + 6) % 7;
		target.setDate(target.getDate() - dayNr + 3);
		const firstThursday = target.valueOf();
		target.setMonth(0, 1);
		if (target.getDay() !== 4) {
			target.setMonth(0, 1 + ((4 - target.getDay() + 7) % 7));
		}
		const weekNum = 1 + Math.ceil((firstThursday - target.valueOf()) / 604800000);
		const year = new Date(firstThursday).getFullYear();
		return `${year}-W${String(weekNum).padStart(2, "0")}`;
	}

	function getWeekDateRange(weekStr: string): string {
		if (!weekStr) return "";
		const parts = weekStr.split("-W");
		if (parts.length !== 2) return "";
		const year = parseInt(parts[0], 10);
		const week = parseInt(parts[1], 10);
		
		const jan1 = new Date(year, 0, 1);
		let firstThursday = jan1;
		if (jan1.getDay() !== 4) {
			firstThursday = new Date(year, 0, 1 + ((4 - jan1.getDay() + 7) % 7));
		}
		
		const mondayOfW1 = new Date(firstThursday.getTime());
		mondayOfW1.setDate(mondayOfW1.getDate() - 3);
		
		const targetMonday = new Date(mondayOfW1.getTime() + (week - 1) * 7 * 24 * 60 * 60 * 1000);
		const targetSunday = new Date(targetMonday.getTime() + 6 * 24 * 60 * 60 * 1000);
		
		const format = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
		return `${format(targetMonday)} 至 ${format(targetSunday)}`;
	}

	async function loadPlans() {
		isLoading = true;
		try {
			const res = await fetch("/api/production-plans?plan_level=day");
			if (res.ok) {
				const json = (await res.json()) as any;
				if (json.success) {
					plans = json.data || [];
					computeWeeksList();
				} else {
					showToast(json.error || "加载计划失败", true);
				}
			} else {
				showToast("网络请求失败", true);
			}
		} catch (err: any) {
			showToast("加载失败: " + err.message, true);
		} finally {
			isLoading = false;
		}
	}

	function computeWeeksList() {
		const weeks = new Set<string>();
		const curWeek = getISOWeekString(new Date().toISOString().slice(0, 10));
		if (curWeek) weeks.add(curWeek);

		plans.forEach((p) => {
			const w = p.year_week || (p.scheduled_date ? getISOWeekString(p.scheduled_date) : "");
			if (w) weeks.add(w);
		});

		weeksList = Array.from(weeks).sort((a, b) => b.localeCompare(a));
		if (!activeWeek || !weeks.has(activeWeek)) {
			activeWeek = curWeek;
		}
	}

	function prevWeek() {
		const idx = weeksList.indexOf(activeWeek);
		if (idx !== -1 && idx < weeksList.length - 1) {
			activeWeek = weeksList[idx + 1];
		}
	}

	function nextWeek() {
		const idx = weeksList.indexOf(activeWeek);
		if (idx > 0) {
			activeWeek = weeksList[idx - 1];
		}
	}

	function resetToCurrentWeek() {
		const cur = getISOWeekString(new Date().toISOString().slice(0, 10));
		if (weeksList.includes(cur)) {
			activeWeek = cur;
		} else {
			weeksList = [cur, ...weeksList].sort((a, b) => b.localeCompare(a));
			activeWeek = cur;
		}
	}

	async function completePlan(planCode: string) {
		try {
			const res = await fetch("/api/production-plans", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					action: "complete_plan",
					plan_code: planCode
				})
			});
			if (res.ok) {
				const json = (await res.json()) as any;
				if (json.success) {
					showToast(`计划 ${planCode} 已标记完工并自动扣减原材料库存！`, false);
					await loadPlans();
				} else {
					showToast(json.error || "完工登记失败", true);
				}
			} else {
				showToast("完工登记失败", true);
			}
		} catch (err: any) {
			showToast("请求失败: " + err.message, true);
		}
	}

	async function dispatchPlan(planCode: string) {
		try {
			const res = await fetch("/api/production-plans", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					action: "dispatch_plan",
					plan_code: planCode
				})
			});
			if (res.ok) {
				const json = (await res.json()) as any;
				if (json.success) {
					showToast(`计划 ${planCode} 已成功下发！`, false);
					await loadPlans();
				} else {
					showToast(json.error || "下发失败", true);
				}
			} else {
				showToast("下发失败", true);
			}
		} catch (err: any) {
			showToast("请求失败: " + err.message, true);
		}
	}

	// Deviation Registration Modal States
	let showDeviationModal = false;
	let isSavingDeviation = false;
	let selectedPlan: ProductionPlan | null = null;
	const deviationReasons = ["设备故障", "原材料缺料", "人员不足", "工艺质量异常", "设计变更", "其他"];
	let formReason = "设备故障";
	let formCustomReason = "";
	let formAction = "";
	let formAdjustedDate = "";
	let formCloseDeviation = false;

	function openDeviationModal(p: ProductionPlan) {
		selectedPlan = p;
		formAction = p.adjustment_action || "";
		formAdjustedDate = p.adjusted_date || p.scheduled_date || "";
		formCloseDeviation = !!p.closed_at;
		
		if (p.deviation_reason) {
			if (deviationReasons.includes(p.deviation_reason)) {
				formReason = p.deviation_reason;
				formCustomReason = "";
			} else {
				formReason = "其他";
				formCustomReason = p.deviation_reason;
			}
		} else {
			formReason = "设备故障";
			formCustomReason = "";
		}
		
		showDeviationModal = true;
	}

	async function saveDeviation() {
		if (!selectedPlan) return;
		
		const reason = formReason === "其他" ? formCustomReason : formReason;
		if (!reason) {
			showToast("请填写偏差原因", true);
			return;
		}

		isSavingDeviation = true;
		try {
			const res = await fetch("/api/production-plans", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					action: "register_deviation",
					plan_code: selectedPlan.plan_code,
					deviation_reason: reason,
					adjustment_action: formAction,
					adjusted_date: formAdjustedDate || undefined,
					close_deviation: formCloseDeviation
				})
			});
			
			if (res.ok) {
				const json = (await res.json()) as any;
				if (json.success) {
					showToast("偏差登记及纠偏措施已成功更新！", false);
					showDeviationModal = false;
					await loadPlans();
				} else {
					showToast(json.error || "保存失败", true);
				}
			} else {
				showToast("保存失败，服务器返回错误", true);
			}
		} catch (err: any) {
			showToast("请求错误: " + err.message, true);
		} finally {
			isSavingDeviation = false;
		}
	}

	onMount(() => {
		loadPlans();
	});

	// Reactive computations for Metrics and Column Groupings
	let delayedPlans: ProductionPlan[] = [];
	let inProgressPlans: ProductionPlan[] = [];
	let completedPlans: ProductionPlan[] = [];

	let fulfillmentRateCount = 0;
	let fulfillmentRateQty = 0;
	let delayedCount = 0;
	let deviationCount = 0;
	let deviationClosureCount = 0;
	let deviationClosureRate = 0;
	let deviationReasonCounts: { reason: string; count: number }[] = [];

	$: {
		const today = new Date().toLocaleDateString("sv").slice(0, 10);
		
		filteredPlans = plans.filter((p) => {
			const w = p.year_week || (p.scheduled_date ? getISOWeekString(p.scheduled_date) : "");
			return w === activeWeek;
		});

		delayedPlans = filteredPlans.filter((p) => p.status !== "已完成" && p.scheduled_date < today);
		inProgressPlans = filteredPlans.filter((p) => p.status !== "已完成" && p.scheduled_date >= today);
		completedPlans = filteredPlans.filter((p) => p.status === "已完成");

		const total = filteredPlans.length;
		const completedCount = completedPlans.length;
		fulfillmentRateCount = total > 0 ? Math.round((completedCount / total) * 100) : 0;

		const totalQty = filteredPlans.reduce((sum, p) => sum + (p.plan_qty || 0), 0);
		const completedQty = filteredPlans.reduce((sum, p) => sum + (p.reported_qty || 0), 0);
		fulfillmentRateQty = totalQty > 0 ? Math.round((completedQty / totalQty) * 100) : 0;

		delayedCount = delayedPlans.length;

		const deviations = filteredPlans.filter((p) => p.deviation_reason);
		deviationCount = deviations.length;

		const closedDeviations = deviations.filter((p) => p.closed_at);
		deviationClosureCount = closedDeviations.length;
		deviationClosureRate = deviationCount > 0 ? Math.round((deviationClosureCount / deviationCount) * 100) : 0;

		const reasonMap: Record<string, number> = {};
		deviations.forEach((p) => {
			const r = p.deviation_reason || "其他";
			reasonMap[r] = (reasonMap[r] || 0) + 1;
		});
		deviationReasonCounts = Object.entries(reasonMap)
			.map(([reason, count]) => ({ reason, count }))
			.sort((a, b) => b.count - a.count);
	}
</script>

<svelte:head>
	<title>{data.module.title} | 运营驾驶舱</title>
</svelte:head>

<div class="min-h-full bg-base-200/50">
	<!-- Module Header & Week Navigator -->
	<section class="border-base-300 bg-base-100 border-b">
		<div class="mx-auto flex max-w-7xl flex-col gap-4 px-6 py-5 lg:flex-row lg:items-end lg:justify-between">
			<div>
				<div class=" flex items-center gap-3">
					<div class="bg-primary/10 text-primary rounded-lg p-3">
						<Icon icon={data.module.icon} class="text-2xl" />
					</div>
					<div>
						<h1 class="text-3xl font-black tracking-normal">{data.module.title}</h1>
						<p class="text-base-content/65 mt-1 text-sm">{data.module.description}</p>
					</div>
				</div>
			</div>

			<!-- Week Navigator -->
			<div class="flex flex-wrap items-center gap-2">
				<div class="join border border-base-300">
					<button class="btn btn-sm join-item bg-base-100 hover:bg-base-200" on:click={prevWeek} title="前一周">
						<Icon icon="mdi:chevron-left" class="text-lg" />
					</button>
					<select class="select select-sm select-bordered join-item font-bold bg-base-100" bind:value={activeWeek}>
						{#each weeksList as week}
							<option value={week}>{week} ({getWeekDateRange(week)})</option>
						{/each}
					</select>
					<button class="btn btn-sm join-item bg-base-100 hover:bg-base-200" on:click={nextWeek} title="后一周">
						<Icon icon="mdi:chevron-right" class="text-lg" />
					</button>
				</div>
				<button class="btn btn-outline btn-sm btn-primary" on:click={resetToCurrentWeek}>
					回到本周
				</button>
			</div>
		</div>
	</section>

	<!-- Main Container -->
	<main class="mx-auto max-w-7xl px-6 py-6 space-y-6">
		
		<!-- 1. KPI Statistics Area -->
		<div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
			<!-- Card 1: Fulfillment Rate Count -->
			<div class="card bg-base-100 border border-base-300 shadow-sm p-4 relative overflow-hidden">
				<div class="text-base-content/60 text-xs font-semibold flex justify-between items-center">
					<span>周计划达成率 (按单)</span>
					<Icon icon="mdi:chart-arc" class="text-lg text-primary" />
				</div>
				<div class="mt-2 flex items-baseline gap-2">
					<span class="text-3xl font-black text-primary">{fulfillmentRateCount}%</span>
					<span class="text-xs text-base-content/50">
						{completedPlans.length} / {filteredPlans.length} 笔
					</span>
				</div>
				<div class="mt-3 w-full">
					<progress class="progress progress-primary w-full" value={fulfillmentRateCount} max="100"></progress>
				</div>
			</div>

			<!-- Card 2: Fulfillment Rate Qty -->
			<div class="card bg-base-100 border border-base-300 shadow-sm p-4 relative overflow-hidden">
				<div class="text-base-content/60 text-xs font-semibold flex justify-between items-center">
					<span>周计划达成率 (按量)</span>
					<Icon icon="mdi:chart-donut" class="text-lg text-secondary" />
				</div>
				<div class="mt-2 flex items-baseline gap-2">
					<span class="text-3xl font-black text-secondary">{fulfillmentRateQty}%</span>
					<span class="text-xs text-base-content/50">
						{filteredPlans.filter(p => p.status === "已完成").reduce((s, p) => s + (p.plan_qty || 0), 0)} / {filteredPlans.reduce((s, p) => s + (p.plan_qty || 0), 0)} 件
					</span>
				</div>
				<div class="mt-3 w-full">
					<progress class="progress progress-secondary w-full" value={fulfillmentRateQty} max="100"></progress>
				</div>
			</div>

			<!-- Card 3: Delayed Plans -->
			<div class="card bg-base-100 border border-base-300 shadow-sm p-4 relative overflow-hidden">
				<div class="text-base-content/60 text-xs font-semibold flex justify-between items-center">
					<span>逾期计划数</span>
					{#if delayedCount > 0}
						<span class="flex h-2 w-2 relative">
							<span class="animate-ping absolute inline-flex h-full w-full rounded-full bg-error opacity-75"></span>
							<span class="relative inline-flex rounded-full h-2 w-2 bg-error"></span>
						</span>
					{:else}
						<Icon icon="mdi:alert-circle-outline" class="text-lg text-success" />
					{/if}
				</div>
				<div class="mt-2 flex items-baseline gap-2">
					<span class="text-3xl font-black {delayedCount > 0 ? 'text-error font-extrabold' : 'text-success'}">{delayedCount}</span>
					<span class="text-xs text-base-content/50">笔排产已逾期</span>
				</div>
				<div class="mt-3 text-xs flex justify-between text-base-content/60">
					<span>待处理异常: {filteredPlans.filter(p => p.deviation_reason && !p.closed_at).length} 笔</span>
					{#if delayedCount > 0}
						<span class="text-error font-medium">需要偏差登记</span>
					{:else}
						<span class="text-success font-medium">本周无逾期计划</span>
					{/if}
				</div>
			</div>

			<!-- Card 4: Deviation Closure Rate -->
			<div class="card bg-base-100 border border-base-300 shadow-sm p-4 relative overflow-hidden">
				<div class="text-base-content/60 text-xs font-semibold flex justify-between items-center">
					<span>偏差关闭率</span>
					<Icon icon="mdi:check-decagram-outline" class="text-lg text-warning" />
				</div>
				<div class="mt-2 flex items-baseline gap-2">
					<span class="text-3xl font-black text-warning">{deviationClosureRate}%</span>
					<span class="text-xs text-base-content/50">
						已结 {deviationClosureCount} / 共 {deviationCount} 笔偏差
					</span>
				</div>
				<div class="mt-3 w-full">
					<progress class="progress progress-warning w-full" value={deviationClosureRate} max="100"></progress>
				</div>
			</div>
		</div>

		<!-- 2. Main Work Area & Sidebar -->
		<div class="grid gap-6 lg:grid-cols-[1fr_300px]">
			
			<!-- Left Column: Plans List (Kanban / Table) -->
			<div class="space-y-4">
				
				<!-- Switch View Controls -->
				<div class="flex items-center justify-between bg-base-100 p-3 rounded-lg border border-base-300 shadow-sm">
					<div class="flex items-center gap-2">
						<span class="font-bold text-sm">排产计划执行明细 ({filteredPlans.length} 笔)</span>
						{#if isLoading}
							<span class="loading loading-spinner loading-xs text-primary"></span>
						{/if}
					</div>
					
					<div class="join">
						<button 
							class="btn btn-xs join-item {activeView === 'kanban' ? 'btn-primary text-white' : 'btn-ghost'}" 
							on:click={() => activeView = 'kanban'}
						>
							<Icon icon="mdi:view-column-outline" class="mr-0.5" /> 看板
						</button>
						<button 
							class="btn btn-xs join-item {activeView === 'table' ? 'btn-primary text-white' : 'btn-ghost'}" 
							on:click={() => activeView = 'table'}
						>
							<Icon icon="mdi:table-large" class="mr-0.5" /> 列表
						</button>
					</div>
				</div>

				<!-- A. Kanban Board View -->
				{#if activeView === 'kanban'}
					<div class="grid gap-4 md:grid-cols-3">
						
						<!-- Col 1: 已延期 -->
						<div class="flex flex-col bg-base-200/50 rounded-xl p-3 border border-base-300 min-h-[500px]">
							<div class="flex justify-between items-center mb-3 pb-2 border-b border-base-300">
								<div class="flex items-center gap-2">
									<span class="w-2.5 h-2.5 rounded-full bg-error"></span>
									<span class="font-bold text-sm text-error">已逾期/延期</span>
								</div>
								<span class="badge badge-error badge-sm text-white font-bold">{delayedPlans.length}</span>
							</div>
							
							<div class="flex-1 space-y-3 overflow-y-auto max-h-[600px] pr-1">
								{#each delayedPlans as plan (plan.plan_code)}
									<div class="card bg-base-100 border-l-4 border-l-error border-y border-r border-base-300 shadow-sm hover:shadow transition-all duration-200" transition:slide>
										<div class="p-4 space-y-3">
											<div class="flex justify-between items-start gap-1">
												<div class="font-mono text-xs font-bold text-base-content/50">{plan.plan_code}</div>
												<span class="badge badge-sm {
													plan.status === '已下发' ? 'badge-primary text-white' : 
													plan.status === '生产中' ? 'badge-info text-white' : 
													'badge-ghost'
												} font-medium text-[9px] uppercase">
													{plan.status}
												</span>
											</div>
											
											<div>
												<div class="font-bold text-sm text-base-content leading-snug">{plan.material_name || '未知成品'}</div>
												<div class="text-[11px] text-base-content/60 font-mono mt-0.5">{plan.material_code}</div>
											</div>
											
											<div class="grid grid-cols-2 gap-1 text-[11px] bg-base-200/30 py-1.5 px-2 rounded border border-base-200">
												<div>
													<span class="text-base-content/50">排产日期:</span> 
													<span class="font-medium text-error">{plan.scheduled_date}</span>
												</div>
												<div>
													<span class="text-base-content/50">计划数:</span> 
													<span class="font-bold">{plan.plan_qty}</span>
												</div>
												{#if plan.reported_qty}
													<div class="col-span-2 text-success font-semibold flex items-center justify-between border-t border-base-200/60 pt-1">
														<span>已报合格: {plan.reported_qty}</span>
														<span>进度: {Math.min(100, Math.round((plan.reported_qty / plan.plan_qty) * 100))}%</span>
													</div>
												{/if}
												<div class="col-span-2 mt-1 border-t border-base-200/60 pt-1 flex items-center gap-1 text-base-content/60">
													<Icon icon="mdi:robot-industrial" />
													<span class="truncate">{plan.equipment_name || plan.equipment_code}</span>
												</div>
											</div>

											<!-- Deviation Status -->
											{#if plan.deviation_reason}
												<div class="text-[11px] p-2 bg-warning/5 rounded border border-warning/20 space-y-1">
													<div class="flex justify-between items-center">
														<span class="text-warning-content font-bold flex items-center gap-1">
															<Icon icon="mdi:alert-decagram" class="text-warning text-xs" />
															{plan.deviation_reason}
														</span>
														{#if plan.closed_at}
															<span class="badge badge-success badge-xs py-1.5 text-[9px] text-white">已关闭</span>
														{:else}
															<span class="badge badge-warning badge-xs py-1.5 text-[9px]">跟踪中</span>
														{/if}
													</div>
													{#if plan.adjustment_action}
														<p class="text-base-content/75 italic">纠偏: {plan.adjustment_action}</p>
													{/if}
													{#if plan.adjusted_date}
														<div class="text-[10px] text-base-content/50">新交期: {plan.adjusted_date}</div>
													{/if}
												</div>
											{:else}
												<div class="text-center p-2 rounded bg-error/5 border border-error/10">
													<span class="text-error text-xs font-semibold flex items-center justify-center gap-1">
														<Icon icon="mdi:alert-circle" />
														异常未登记
													</span>
												</div>
											{/if}

											<!-- Actions -->
											<div class="flex gap-2 pt-1 border-t border-base-100">
												<button 
													class="btn btn-xs btn-error btn-outline flex-1" 
													on:click={() => openDeviationModal(plan)}
												>
													<Icon icon="mdi:file-document-edit" /> 异常登记
												</button>
												<button 
													class="btn btn-xs btn-success text-white flex-1"
													on:click={() => completePlan(plan.plan_code)}
												>
													完工
												</button>
											</div>
										</div>
									</div>
								{:else}
									<div class="text-center py-8 text-xs text-base-content/40">本周无延期计划</div>
								{/each}
							</div>
						</div>

						<!-- Col 2: 进行中 -->
						<div class="flex flex-col bg-base-200/50 rounded-xl p-3 border border-base-300 min-h-[500px]">
							<div class="flex justify-between items-center mb-3 pb-2 border-b border-base-300">
								<div class="flex items-center gap-2">
									<span class="w-2.5 h-2.5 rounded-full bg-info"></span>
									<span class="font-bold text-sm text-info">执行中/正常</span>
								</div>
								<span class="badge badge-info badge-sm text-white font-bold">{inProgressPlans.length}</span>
							</div>

							<div class="flex-1 space-y-3 overflow-y-auto max-h-[600px] pr-1">
								{#each inProgressPlans as plan (plan.plan_code)}
									<div class="card bg-base-100 border-l-4 border-l-info border-y border-r border-base-300 shadow-sm hover:shadow transition-all duration-200" transition:slide>
										<div class="p-4 space-y-3">
											<div class="flex justify-between items-start gap-1">
												<div class="font-mono text-xs font-bold text-base-content/50">{plan.plan_code}</div>
												<span class="badge badge-sm {
													plan.status === '已下发' ? 'badge-primary text-white' : 
													plan.status === '生产中' ? 'badge-info text-white' : 
													'badge-ghost'
												} font-medium text-[9px] uppercase">
													{plan.status}
												</span>
											</div>

											<div>
												<div class="font-bold text-sm text-base-content leading-snug">{plan.material_name || '未知成品'}</div>
												<div class="text-[11px] text-base-content/60 font-mono mt-0.5">{plan.material_code}</div>
											</div>

											<div class="grid grid-cols-2 gap-1 text-[11px] bg-base-200/30 py-1.5 px-2 rounded border border-base-200">
												<div>
													<span class="text-base-content/50">排产日期:</span> 
													<span class="font-medium text-base-content">{plan.scheduled_date}</span>
												</div>
												<div>
													<span class="text-base-content/50">计划数:</span> 
													<span class="font-bold">{plan.plan_qty}</span>
												</div>
												{#if plan.reported_qty}
													<div class="col-span-2 text-success font-semibold flex items-center justify-between border-t border-base-200/60 pt-1">
														<span>已报合格: {plan.reported_qty}</span>
														<span>进度: {Math.min(100, Math.round((plan.reported_qty / plan.plan_qty) * 100))}%</span>
													</div>
												{/if}
												<div class="col-span-2 mt-1 border-t border-base-200/60 pt-1 flex items-center gap-1 text-base-content/60">
													<Icon icon="mdi:robot-industrial" />
													<span class="truncate">{plan.equipment_name || plan.equipment_code}</span>
												</div>
											</div>

											<!-- If deviation registered early -->
											{#if plan.deviation_reason}
												<div class="text-[11px] p-2 bg-warning/5 rounded border border-warning/20 space-y-1">
													<div class="flex justify-between items-center text-warning-content font-bold">
														<span class="flex items-center gap-1">
															<Icon icon="mdi:alert-decagram" />
															{plan.deviation_reason}
														</span>
														{#if plan.closed_at}
															<span class="badge badge-success badge-xs py-1.5 text-[9px] text-white">已关闭</span>
														{:else}
															<span class="badge badge-warning badge-xs py-1.5 text-[9px]">跟踪中</span>
														{/if}
													</div>
													{#if plan.adjustment_action}
														<p class="text-base-content/75 italic">纠偏: {plan.adjustment_action}</p>
													{/if}
												</div>
											{/if}

											<!-- Actions -->
											<div class="flex gap-2 pt-1 border-t border-base-100">
												{#if plan.status === '排产中' || plan.status === '待排产'}
													<button 
														class="btn btn-xs btn-outline btn-info flex-1"
														on:click={() => dispatchPlan(plan.plan_code)}
													>
														<Icon icon="mdi:send" /> 下发
													</button>
												{/if}
												<button 
													class="btn btn-xs btn-success text-white flex-1"
													on:click={() => completePlan(plan.plan_code)}
												>
													完工
												</button>
												<button 
													class="btn btn-xs btn-ghost btn-square text-warning border border-base-300"
													on:click={() => openDeviationModal(plan)}
													title="登记偏差"
												>
													<Icon icon="mdi:alert-outline" />
												</button>
											</div>
										</div>
									</div>
								{:else}
									<div class="text-center py-8 text-xs text-base-content/40">本周无进行中计划</div>
								{/each}
							</div>
						</div>

						<!-- Col 3: 已完成 -->
						<div class="flex flex-col bg-base-200/50 rounded-xl p-3 border border-base-300 min-h-[500px]">
							<div class="flex justify-between items-center mb-3 pb-2 border-b border-base-300">
								<div class="flex items-center gap-2">
									<span class="w-2.5 h-2.5 rounded-full bg-success"></span>
									<span class="font-bold text-sm text-success">已完工</span>
								</div>
								<span class="badge badge-success badge-sm text-white font-bold">{completedPlans.length}</span>
							</div>

							<div class="flex-1 space-y-3 overflow-y-auto max-h-[600px] pr-1">
								{#each completedPlans as plan (plan.plan_code)}
									<div class="card bg-base-100 border-l-4 border-l-success border-y border-r border-base-300 shadow-sm hover:shadow transition-all duration-200" transition:slide>
										<div class="p-4 space-y-3">
											<div class="flex justify-between items-start gap-1">
												<div class="font-mono text-xs font-bold text-base-content/50">{plan.plan_code}</div>
												<span class="badge badge-success badge-sm text-white text-[9px]">已完工</span>
											</div>

											<div>
												<div class="font-bold text-sm text-base-content leading-snug">{plan.material_name || '未知成品'}</div>
												<div class="text-[11px] text-base-content/60 font-mono mt-0.5">{plan.material_code}</div>
											</div>

											<div class="grid grid-cols-2 gap-1 text-[11px] bg-base-200/30 py-1.5 px-2 rounded border border-base-200">
												<div>
													<span class="text-base-content/50">排产日期:</span> 
													<span>{plan.scheduled_date}</span>
												</div>
												<div>
													<span class="text-base-content/50">计划数:</span> 
													<span class="font-bold">{plan.plan_qty}</span>
												</div>
												<div class="col-span-2 mt-1 border-t border-base-200/60 pt-1 flex items-center gap-1 text-base-content/60">
													<Icon icon="mdi:robot-industrial" />
													<span class="truncate">{plan.equipment_name || plan.equipment_code}</span>
												</div>
											</div>

											<!-- If deviation registered -->
											{#if plan.deviation_reason}
												<div class="text-[11px] p-2 bg-success/5 rounded border border-success/20 space-y-1">
													<div class="flex justify-between items-center text-success font-bold">
														<span class="flex items-center gap-1">
															<Icon icon="mdi:check-decagram" />
															{plan.deviation_reason} (偏差关闭)
														</span>
													</div>
													{#if plan.adjustment_action}
														<p class="text-base-content/75 italic">纠偏: {plan.adjustment_action}</p>
													{/if}
												</div>
											{/if}
										</div>
									</div>
								{:else}
									<div class="text-center py-8 text-xs text-base-content/40">暂无已完工计划</div>
								{/each}
							</div>
						</div>

					</div>
				{/if}

				<!-- B. Table List View -->
				{#if activeView === 'table'}
					<div class="overflow-x-auto bg-base-100 border border-base-300 rounded-lg shadow-sm">
						<table class="table table-zebra w-full table-sm">
							<thead>
								<tr class="bg-base-200">
									<th>计划编码</th>
									<th>成品名称 / 编码</th>
									<th>排产日期</th>
									<th>计划数</th>
									<th>生产设备</th>
									<th>状态</th>
									<th>异常原因 / 纠偏措施</th>
									<th class="text-center">操作</th>
								</tr>
							</thead>
							<tbody>
								{#each filteredPlans as plan (plan.plan_code)}
									<tr>
										<td class="font-mono text-xs font-semibold">{plan.plan_code}</td>
										<td>
											<div class="font-bold text-xs">{plan.material_name || '未知成品'}</div>
											<div class="text-[10px] text-base-content/50 font-mono">{plan.material_code}</div>
										</td>
										<td>
											{#if plan.status !== '已完成' && plan.scheduled_date < new Date().toLocaleDateString("sv").slice(0, 10)}
												<span class="text-error font-medium">{plan.scheduled_date}</span>
											{:else}
												<span>{plan.scheduled_date}</span>
											{/if}
										</td>
										<td>
											<span class="font-bold">{plan.plan_qty}</span>
											{#if plan.reported_qty}
												<div class="text-[10px] text-success font-semibold mt-0.5">已报: {plan.reported_qty}</div>
											{/if}
										</td>
										<td class="text-xs">{plan.equipment_name || plan.equipment_code}</td>
										<td>
											{#if plan.status === '已完成'}
												<span class="badge badge-success badge-sm text-white">已完成</span>
											{:else if plan.status === '已下发'}
												<span class="badge badge-primary badge-sm text-white">已下发</span>
											{:else if plan.status === '生产中'}
												<span class="badge badge-info badge-sm text-white">生产中</span>
											{:else}
												<span class="badge badge-ghost badge-sm">{plan.status}</span>
											{/if}
										</td>
										<td>
											{#if plan.deviation_reason}
												<div class="max-w-[200px] text-xs">
													<div class="font-semibold text-warning flex items-center gap-1">
														<Icon icon="mdi:alert-decagram" />
														{plan.deviation_reason}
													</div>
													{#if plan.adjustment_action}
														<div class="text-[10px] text-base-content/60 truncate" title={plan.adjustment_action}>
															措: {plan.adjustment_action}
														</div>
													{/if}
													{#if plan.closed_at}
														<span class="text-[10px] text-success font-medium">● 偏差已结案</span>
													{:else}
														<span class="text-[10px] text-warning font-medium">● 追踪闭环中</span>
													{/if}
												</div>
											{:else if plan.status !== '已完成' && plan.scheduled_date < new Date().toLocaleDateString("sv").slice(0, 10)}
												<span class="text-error font-bold text-xs flex items-center gap-0.5">
													<Icon icon="mdi:alert-circle" /> 延期未登记
												</span>
											{:else}
												<span class="text-base-content/30">-</span>
											{/if}
										</td>
										<td class="text-center">
											<div class="flex justify-center gap-1">
												{#if plan.status !== '已完成'}
													{#if plan.status === '排产中' || plan.status === '待排产'}
														<button 
															class="btn btn-xs btn-outline btn-info"
															on:click={() => dispatchPlan(plan.plan_code)}
														>
															下发
														</button>
													{/if}
													<button 
														class="btn btn-xs btn-success text-white"
														on:click={() => completePlan(plan.plan_code)}
													>
														完工
													</button>
													<button 
														class="btn btn-xs btn-warning text-black"
														on:click={() => openDeviationModal(plan)}
													>
														异常登记
													</button>
												{:else}
													<span class="text-success text-xs font-semibold flex items-center gap-0.5">
														<Icon icon="mdi:check-circle" /> 完结
													</span>
												{/if}
											</div>
										</td>
									</tr>
								{:else}
									<tr>
										<td colspan="8" class="text-center py-8 text-base-content/40">该周无排产记录</td>
									</tr>
								{/each}
							</tbody>
						</table>
					</div>
				{/if}

			</div>

			<!-- Right Column: Sidebar Analytics & Guides -->
			<div class="space-y-6">
				<!-- KPI Reason Breakdown Card -->
				<div class="card bg-base-100 border border-base-300 shadow-sm">
					<div class="card-body p-5 space-y-4">
						<h3 class="card-title text-sm font-black flex items-center gap-2 pb-2 border-b border-base-200">
							<Icon icon="mdi:chart-bar" class="text-secondary text-lg" />
							异常原因统计
						</h3>
						
						<div class="space-y-3">
							{#each deviationReasonCounts as item}
								<div class="space-y-1">
									<div class="flex items-center justify-between text-xs">
										<span class="font-medium text-base-content/80">{item.reason}</span>
										<span class="text-neutral-500 font-bold">{item.count} 次</span>
									</div>
									<progress 
										class="progress progress-secondary w-full" 
										value={item.count} 
										max={deviationCount || 1}
									></progress>
								</div>
							{:else}
								<div class="text-base-content/40 text-xs py-4 text-center">本周无异常记录</div>
							{/each}
						</div>
					</div>
				</div>

				<!-- PDCA Loop Guide Card -->
				<div class="card bg-base-100 border border-base-300 shadow-sm">
					<div class="card-body p-5 space-y-4">
						<h3 class="card-title text-sm font-black flex items-center gap-2 pb-2 border-b border-base-200">
							<Icon icon="mdi:check-network-outline" class="text-primary text-lg" />
							PDCA 闭环管控流程
						</h3>
						<div class="text-xs space-y-3 text-base-content/75 leading-relaxed">
							<div class="flex gap-2">
								<span class="badge badge-sm badge-error text-white font-bold shrink-0">P</span>
								<p><strong>计划逾期提醒：</strong>每日凌晨系统将未完工计划对比排产交期，自动判定“已延期”并标红预警。</p>
							</div>
							<div class="flex gap-2">
								<span class="badge badge-sm badge-warning text-white font-bold shrink-0">D</span>
								<p><strong>原因登记与纠偏：</strong>生产调度确认异常，在此处发起“偏差登记”，描述现场应对措施并锁定责任。</p>
							</div>
							<div class="flex gap-2">
								<span class="badge badge-sm badge-info text-white font-bold shrink-0">C</span>
								<p><strong>交期重调 (Reschedule)：</strong>填写调整后的排产日期，自动同步更新生产负荷和工位占用情况。</p>
							</div>
							<div class="flex gap-2">
								<span class="badge badge-sm badge-success text-white font-bold shrink-0">A</span>
								<p><strong>完结销项：</strong>现场制造并完工报工时，可直接在此处勾选“偏差关闭”或标记“完工”，关闭闭环。</p>
							</div>
						</div>
					</div>
				</div>

				<!-- Module list for quick jumps -->
				<div class="card bg-base-100 border border-base-300 shadow-sm">
					<div class="card-body p-5 space-y-4">
						<h3 class="card-title text-sm font-black flex items-center gap-2 pb-2 border-b border-base-200">
							<Icon icon="mdi:link-variant" class="text-neutral text-lg" />
							相关模块导航
						</h3>
						<div class="space-y-2">
							{#each data.section.modules as module}
								<a
									class={`border border-base-300 hover:border-primary flex items-center gap-3 rounded-lg p-2.5 text-xs font-semibold transition ${module.slug === data.module.slug ? "bg-primary text-primary-content border-primary" : "bg-base-100 text-base-content"}`}
									href="/{module.slug}"
								>
									<Icon icon={module.icon} class="shrink-0 text-base" />
									<span class="truncate">{module.title}</span>
								</a>
							{/each}
						</div>
					</div>
				</div>

			</div>
		</div>

	</main>
</div>

<!-- 3. Deviation Registration Modal -->
{#if showDeviationModal && selectedPlan}
	<div class="modal modal-open z-50">
		<div class="modal-box max-w-md bg-base-100 border border-base-300 shadow-xl p-5">
			<h3 class="font-black text-lg flex items-center gap-2 border-b border-base-200 pb-3">
				<Icon icon="mdi:alert-circle" class="text-warning text-xl" />
				计划异常偏差登记与纠偏
			</h3>
			
			<div class="py-4 space-y-4 text-sm">
				<!-- Plan Context Details -->
				<div class="p-3 bg-base-200/50 rounded-lg space-y-1.5 text-xs border border-base-300/60">
					<div class="flex justify-between">
						<span class="text-base-content/60">排产编码:</span>
						<span class="font-mono font-bold text-base-content">{selectedPlan.plan_code}</span>
					</div>
					<div class="flex justify-between">
						<span class="text-base-content/60">生产品种:</span>
						<span class="font-bold text-base-content truncate max-w-[240px]" title={selectedPlan.material_name}>
							{selectedPlan.material_name} ({selectedPlan.material_code})
						</span>
					</div>
					<div class="flex justify-between">
						<span class="text-base-content/60">原计划日期:</span>
						<span class="font-medium text-base-content">{selectedPlan.scheduled_date}</span>
					</div>
					<div class="flex justify-between">
						<span class="text-base-content/60">排产计划数:</span>
						<span class="font-bold text-base-content">{selectedPlan.plan_qty} 件</span>
					</div>
				</div>

				<!-- Deviation Reason -->
				<div class="form-control w-full">
					<label class="label font-bold text-xs" for="deviation-reason">
						<span class="label-text">异常偏差原因类别</span>
					</label>
					<select 
						id="deviation-reason"
						class="select select-bordered select-sm w-full" 
						bind:value={formReason}
					>
						{#each deviationReasons as reason}
							<option value={reason}>{reason}</option>
						{/each}
					</select>
				</div>

				{#if formReason === "其他"}
					<div class="form-control w-full" transition:slide>
						<label class="label font-bold text-xs" for="custom-reason">
							<span class="label-text">自定义原因描述</span>
						</label>
						<input 
							id="custom-reason"
							type="text" 
							placeholder="请输入详细的异常原因原因..." 
							class="input input-bordered input-sm w-full" 
							bind:value={formCustomReason}
						/>
					</div>
				{/if}

				<!-- Correction Action -->
				<div class="form-control w-full">
					<label class="label font-bold text-xs" for="adjustment-action">
						<span class="label-text">纠偏与改进措施</span>
					</label>
					<textarea 
						id="adjustment-action"
						class="textarea textarea-bordered textarea-sm w-full h-20" 
						placeholder="请填写调整及改进措施，如：更换模具/调度物料/加派人手..."
						bind:value={formAction}
					></textarea>
				</div>

				<!-- Date Rescheduling -->
				<div class="form-control w-full">
					<label class="label font-bold text-xs" for="adjusted-date">
						<span class="label-text">调整后排产时间 (Reschedule)</span>
					</label>
					<input 
						id="adjusted-date"
						type="date" 
						class="input input-bordered input-sm w-full font-mono" 
						bind:value={formAdjustedDate}
					/>
					<label class="label text-[10px] text-base-content/50" for="adjusted-date">
						若需要变更排产生产日期，请在此调整。系统会自动更新机位占用和周指标。
					</label>
				</div>

				<!-- Close checkbox -->
				<div class="form-control border border-base-300 rounded-lg p-3 bg-base-200/20 mt-2">
					<label class="label cursor-pointer justify-start gap-3 py-1" for="close-deviation">
						<input 
							id="close-deviation"
							type="checkbox" 
							class="checkbox checkbox-primary checkbox-sm" 
							bind:checked={formCloseDeviation}
						/>
						<span class="label-text font-bold text-xs">是否同步关闭此项异常 (结案)</span>
					</label>
					<p class="text-[10px] text-base-content/50 pl-7 leading-relaxed">
						勾选关闭后，此项偏差指标会被判定为“已结案”。如果不勾选，系统会在看板上继续以“偏差跟踪中”状态予以黄色警告。
					</p>
				</div>
			</div>

			<!-- Actions button row -->
			<div class="modal-action border-t border-base-200 pt-3 flex gap-2">
				<button class="btn btn-neutral btn-sm" on:click={() => showDeviationModal = false}>取消</button>
				<button 
					class="btn btn-primary btn-sm text-white" 
					on:click={saveDeviation}
					disabled={isSavingDeviation}
				>
					{#if isSavingDeviation}
						<span class="loading loading-spinner loading-xs mr-1"></span>
					{/if}
					保存偏差登记
				</button>
			</div>
		</div>
		<div
			class="modal-backdrop bg-black/40"
			role="button"
			tabindex="0"
			on:click={() => showDeviationModal = false}
			on:keydown={(event) => {
				if (event.key === "Enter" || event.key === " ") {
					event.preventDefault();
					showDeviationModal = false;
				}
			}}
		></div>
	</div>
{/if}

<!-- Toast feedback -->
{#if toastMessage}
	<div class="toast toast-end toast-bottom z-50" transition:fade>
		<div class="alert {toastIsError ? 'alert-error' : 'alert-success'} text-white shadow-lg text-xs font-semibold py-2.5 px-3.5 rounded-lg flex gap-2">
			<Icon icon={toastIsError ? "mdi:alert-circle" : "mdi:check-circle"} class="text-base shrink-0" />
			<span>{toastMessage}</span>
		</div>
	</div>
{/if}

<style>
	/* Custom scrollbar for Kanban board column scroll */
	::-webkit-scrollbar {
		width: 4px;
		height: 4px;
	}
	::-webkit-scrollbar-track {
		background: transparent;
	}
	::-webkit-scrollbar-thumb {
		background: rgba(0, 0, 0, 0.1);
		border-radius: 4px;
	}
	::-webkit-scrollbar-thumb:hover {
		background: rgba(0, 0, 0, 0.2);
	}
</style>
