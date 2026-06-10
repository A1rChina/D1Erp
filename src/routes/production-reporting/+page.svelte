<script lang="ts">
	import Icon from "@iconify/svelte";
	import { onMount } from "svelte";

	type Plan = {
		id: number;
		plan_code: string;
		forecast_code: string;
		execution_code: string;
		plan_qty: number;
		status: string; // 排产中 | 已下发 | 已完成
		plan_level: string; // day
		scheduled_date: string;
		equipment_code: string;
		equipment_name?: string;
		tooling_code: string;
		tooling_name?: string;
		material_code?: string;
		material_name?: string;
		estimated_duration_minutes: number;
		remark: string | null;
	};

	type ReportingLog = {
		id: number;
		reporting_code: string;
		forecast_code: string;
		plan_code: string;
		reported_qty: number;
		defect_qty: number;
		operator: string;
		status: string;
		remark: string | null;
		created_at: string;
		material_name?: string;
		material_code?: string;
		equipment_code?: string;
		tooling_code?: string;
	};

	type BomPreviewItem = {
		material_code: string;
		material_name: string;
		usage_per_unit: number;
		required: number;
		available: number;
		unit: string;
		short: number;
	};

	// State variables
	let plans: Plan[] = [];
	let reportingLogs: ReportingLog[] = [];
	let equipments: any[] = [];
	let toolings: any[] = [];
	let scanInput = "";
	let scanInputEl: HTMLInputElement;
	let searchTask = "";
	let searchHistory = "";
	let activeTab = "tasks"; // tasks | history

	// Statistics
	let pendingTasksCount = 0;
	let reportedToday = 0;
	let defectsToday = 0;
	let fpyRate = 100.0;

	// Modal state
	let showModal = false;
	let modalPlan: Plan | null = null;
	let goodQty = 0;
	let defectQty = 0;
	let operator = "";
	let remark = "";
	let isSubmitting = false;
	let bomPreviewList: BomPreviewItem[] = [];
	let isLoadingBomPreview = false;

	// Toast notification
	let toastMsg = "";
	let toastIsError = false;
	let toastTimeout: any;

	function showToast(msg: string, isError = false) {
		toastMsg = msg;
		toastIsError = isError;
		if (toastTimeout) clearTimeout(toastTimeout);
		toastTimeout = setTimeout(() => {
			toastMsg = "";
		}, 4000);
	}

	onMount(async () => {
		// Restore operator from localStorage
		operator = localStorage.getItem("d1-manager.production-reporting.operator") || "";
		await loadMetadata();
		refocusScanInput();
	});

	async function loadMetadata() {
		try {
			// 1. Fetch Day Plans
			const plansRes = await fetch("/api/production-plans?plan_level=day");
			if (plansRes.ok) {
				const json = (await plansRes.json()) as any;
				plans = json.data || [];
			}

			// 2. Fetch Equipments
			const eqRes = await fetch("/api/equipment-management");
			if (eqRes.ok) {
				const json = (await eqRes.json()) as any;
				equipments = json.data || [];
			}

			// 3. Fetch Toolings
			const tlRes = await fetch("/api/tooling-management");
			if (tlRes.ok) {
				const json = (await tlRes.json()) as any;
				toolings = json.data || [];
			}

			// 4. Fetch Reporting Logs
			await refreshHistory();
			calculateMetrics();
		} catch (err: any) {
			showToast("加载主数据失败: " + err.message, true);
		}
	}

	async function refreshHistory() {
		const res = await fetch("/api/production-reporting");
		if (res.ok) {
			const json = (await res.json()) as any;
			reportingLogs = json.data || [];
		}
	}

	function calculateMetrics() {
		pendingTasksCount = plans.filter((p) => p.status !== "已完成").length;

		// Filter reporting logs today (matching YYYY-MM-DD from created_at)
		const todayStr = new Date().toISOString().slice(0, 10);
		const todayLogs = reportingLogs.filter((log) => log.created_at.startsWith(todayStr));
		
		reportedToday = todayLogs.reduce((sum, log) => sum + log.reported_qty, 0);
		defectsToday = todayLogs.reduce((sum, log) => sum + log.defect_qty, 0);

		const totalReportedToday = reportedToday + defectsToday;
		fpyRate = totalReportedToday > 0 ? parseFloat(((reportedToday / totalReportedToday) * 100).toFixed(1)) : 100.0;
	}

	function refocusScanInput() {
		setTimeout(() => {
			if (scanInputEl) scanInputEl.focus();
		}, 150);
	}

	// Barcode / QR code scan handler
	function handleBarcodeSubmit() {
		const code = scanInput.trim();
		if (!code) return;
		scanInput = "";

		// Look for task (day plan)
		const matchedPlan = plans.find((p) => p.plan_code.toLowerCase() === code.toLowerCase());
		if (matchedPlan) {
			if (matchedPlan.status === "已完成") {
				// Find existing log
				const log = reportingLogs.find((l) => l.plan_code === matchedPlan.plan_code);
				if (log) {
					showToast(`计划单 [${matchedPlan.plan_code}] 已于 ${log.created_at.slice(5,16)} 完成报工！良品:${log.reported_qty}, 不良:${log.defect_qty}`, true);
				} else {
					showToast(`计划单 [${matchedPlan.plan_code}] 已是已完成状态`, true);
				}
				refocusScanInput();
				return;
			}
			openReportingModal(matchedPlan);
			showToast("扫码成功：已载入计划单 " + matchedPlan.plan_code);
		} else {
			// Look if it is already completed in history
			const completedLog = reportingLogs.find((l) => l.plan_code.toLowerCase() === code.toLowerCase());
			if (completedLog) {
				showToast(`计划单 [${completedLog.plan_code}] 已于 ${completedLog.created_at.slice(5,16)} 完成报工！良品:${completedLog.reported_qty}, 不良:${completedLog.defect_qty}`, true);
			} else {
				showToast("未找到该排产计划，请确认编码是否正确", true);
			}
			refocusScanInput();
		}
	}

	function openReportingModal(plan: Plan) {
		modalPlan = plan;
		goodQty = plan.plan_qty; // Default qualified qty to planned qty
		defectQty = 0;
		remark = "";
		bomPreviewList = [];
		showModal = true;
		
		// Trigger BOM preview calculation
		fetchBomPreview(plan.material_code || "", goodQty + defectQty);
	}

	function closeModal() {
		showModal = false;
		modalPlan = null;
		refocusScanInput();
	}

	// Fetch BOM preview dynamically when quantities change
	async function fetchBomPreview(materialCode: string, qty: number) {
		if (!materialCode || qty <= 0) {
			bomPreviewList = [];
			return;
		}
		isLoadingBomPreview = true;
		try {
			const res = await fetch(
				`/api/production-plans?action=simulate&material_code=${encodeURIComponent(materialCode)}&quantity=${qty}`
			);
			if (res.ok) {
				const json = (await res.json()) as any;
				if (json.success) {
					bomPreviewList = json.data.rawMaterials || [];
				}
			}
		} catch (err) {
			console.error("加载BOM耗料预览失败", err);
		} finally {
			isLoadingBomPreview = false;
		}
	}

	// Trigger preview query reactively
	$: if (showModal && modalPlan && (goodQty >= 0 || defectQty >= 0)) {
		const total = (parseInt(goodQty as any) || 0) + (parseInt(defectQty as any) || 0);
		fetchBomPreview(modalPlan.material_code || "", total);
	}

	async function submitCompletionReport() {
		if (!modalPlan) return;
		if (goodQty == null || goodQty < 0) {
			showToast("良品数输入不合法", true);
			return;
		}
		if (defectQty == null || defectQty < 0) {
			showToast("不良品数输入不合法", true);
			return;
		}
		if (!operator.trim()) {
			showToast("请填写报工操作员姓名", true);
			return;
		}

		const total = parseInt(goodQty as any) + parseInt(defectQty as any);
		if (total <= 0) {
			showToast("报工良品与不良品合计必须大于 0", true);
			return;
		}

		isSubmitting = true;
		try {
			// Save operator to localStorage for convenience
			localStorage.setItem("d1-manager.production-reporting.operator", operator.trim());

			const res = await fetch("/api/production-reporting", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					action: "report_completion",
					plan_code: modalPlan.plan_code,
					reported_qty: goodQty,
					defect_qty: defectQty,
					operator: operator.trim(),
					remark: remark.trim()
				})
			});

			if (res.ok) {
				const json = (await res.json()) as any;
				if (json.success) {
					showToast(`计划单 ${modalPlan.plan_code} 报工成功！报工单号: ${json.reporting_code}`);
					closeModal();
					await loadMetadata();
				} else {
					showToast(json.error || "报工失败", true);
				}
			} else {
				const json = (await res.json()) as any;
				showToast(json.error || "网络请求失败", true);
			}
		} catch (err: any) {
			showToast("报工提交出错: " + err.message, true);
		} finally {
			isSubmitting = false;
		}
	}

	// Filters
	$: filteredTasks = plans
		.filter((p) => {
			if (p.plan_level !== "day") return false;
			const matchSearch = searchTask.trim().toLowerCase();
			if (!matchSearch) return true;
			return (
				p.plan_code.toLowerCase().includes(matchSearch) ||
				(p.material_name || "").toLowerCase().includes(matchSearch) ||
				(p.material_code || "").toLowerCase().includes(matchSearch) ||
				(p.equipment_code || "").toLowerCase().includes(matchSearch)
			);
		})
		.sort((a, b) => {
			// Pending first, then completed
			if (a.status !== b.status) {
				return a.status === "已完成" ? 1 : -1;
			}
			return b.scheduled_date.localeCompare(a.scheduled_date);
		});

	$: filteredHistory = reportingLogs.filter((log) => {
		const matchSearch = searchHistory.trim().toLowerCase();
		if (!matchSearch) return true;
		return (
			log.reporting_code.toLowerCase().includes(matchSearch) ||
			log.plan_code.toLowerCase().includes(matchSearch) ||
			(log.material_name || "").toLowerCase().includes(matchSearch) ||
			(log.material_code || "").toLowerCase().includes(matchSearch) ||
			log.operator.toLowerCase().includes(matchSearch)
		);
	});
</script>

<svelte:head>
	<title>车间生产报工操作台 | D1 Manager</title>
</svelte:head>

<div class="min-h-full bg-base-200/50 pb-12">
	
	<!-- Top breadcrumbs and headers -->
	<section class="border-base-300 bg-base-100 border-b">
		<div class="mx-auto flex max-w-7xl flex-col gap-4 px-6 py-5 lg:flex-row lg:items-end lg:justify-between">
			<div>
				<div class="breadcrumbs text-base-content/60 text-sm">
					<ul>
						<li><a href="/">ERP 工作台</a></li>
						<li>生产执行</li>
						<li>机台任务报工</li>
					</ul>
				</div>
				<div class="mt-3 flex items-center gap-3">
					<div class="bg-primary/10 text-primary rounded-lg p-3">
						<Icon icon="mdi:account-hard-hat-outline" class="text-2xl" />
					</div>
					<div>
						<h1 class="text-3xl font-black tracking-normal">车间机台任务报工台</h1>
						<p class="text-base-content/65 mt-1 text-sm">
							支持扫枪极速扫码报工、良品与不良品登记、自动扣减 BOM 原材料库存。
						</p>
					</div>
				</div>
			</div>

			<!-- Status indicator / global action -->
			<div class="flex items-center gap-2">
				<button class="btn btn-outline btn-sm" on:click={loadMetadata} title="刷新页面数据">
					<Icon icon="mdi:refresh" class="text-lg" />
					同步更新
				</button>
			</div>
		</div>
	</section>

	<main class="mx-auto max-w-7xl space-y-6 px-6 py-6">
		
		<!-- 1. Barcode Scanning Area (Scan Center) -->
		<section class="card border-primary/20 bg-gradient-to-br from-primary/10 to-base-100 border shadow-md overflow-hidden relative">
			<!-- Scanning status decorative background pulse -->
			<div class="absolute -right-6 -bottom-6 w-32 h-32 bg-primary/10 rounded-full blur-2xl animate-pulse"></div>
			
			<div class="card-body p-6 relative z-10 flex flex-col md:flex-row items-center justify-between gap-6">
				<div class="flex items-center gap-4">
					<div class="bg-primary text-primary-content rounded-full p-4 shadow-lg animate-bounce duration-1000">
						<Icon icon="mdi:barcode-scan" class="text-3xl" />
					</div>
					<div>
						<h3 class="text-lg font-black tracking-wide">扫码快速报工区</h3>
						<p class="text-xs text-base-content/60 mt-1">
							将光标置于下方输入框中，直接使用扫码枪扫描流转单上的<strong>二维码/条形码</strong>。
						</p>
					</div>
				</div>

				<form on:submit|preventDefault={handleBarcodeSubmit} class="w-full md:w-auto flex-1 max-w-md">
					<div class="relative">
						<input
							type="text"
							placeholder="扫描计划单号进行快速报工 (例如 PLN-20260609-001)..."
							class="input input-lg input-bordered w-full pr-12 font-mono text-sm font-extrabold focus:outline-primary/50 focus:border-primary shadow-sm bg-base-100"
							bind:value={scanInput}
							bind:this={scanInputEl}
							on:blur={refocusScanInput}
						/>
						<button 
							type="submit" 
							class="btn btn-circle btn-primary btn-sm absolute right-3 top-3.5"
							title="提交扫码单号"
						>
							<Icon icon="mdi:arrow-right" class="text-lg" />
						</button>
					</div>
				</form>
			</div>
		</section>

		<!-- 2. Metrics Indicator Cards -->
		<section class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
			<!-- 待报工任务 -->
			<div class="stats border-base-300 bg-base-100 border shadow-sm">
				<div class="stat py-4">
					<div class="stat-figure text-warning">
						<Icon icon="mdi:clipboard-play-outline" class="text-2xl" />
					</div>
					<div class="stat-title text-xs font-bold opacity-60">待报工机台任务</div>
					<div class="stat-value mt-1 text-2xl font-black text-warning">{pendingTasksCount} <span class="text-xs font-normal opacity-50">个</span></div>
				</div>
			</div>
			<!-- 今日已报工合格数 -->
			<div class="stats border-base-300 bg-base-100 border shadow-sm">
				<div class="stat py-4">
					<div class="stat-figure text-success">
						<Icon icon="mdi:check-decagram-outline" class="text-2xl" />
					</div>
					<div class="stat-title text-xs font-bold opacity-60">今日完工合格数</div>
					<div class="stat-value mt-1 text-2xl font-black text-success">{reportedToday} <span class="text-xs font-normal opacity-50">件</span></div>
				</div>
			</div>
			<!-- 今日不良数 -->
			<div class="stats border-base-300 bg-base-100 border shadow-sm">
				<div class="stat py-4">
					<div class="stat-figure text-error">
						<Icon icon="mdi:close-octagon-outline" class="text-2xl" />
					</div>
					<div class="stat-title text-xs font-bold opacity-60">今日生产不良数</div>
					<div class="stat-value mt-1 text-2xl font-black text-error">{defectsToday} <span class="text-xs font-normal opacity-50">件</span></div>
				</div>
			</div>
			<!-- FPY合格率 -->
			<div class="stats border-base-300 bg-base-100 border shadow-sm">
				<div class="stat py-4">
					<div class="stat-figure text-primary">
						<Icon icon="mdi:chart-donut" class="text-2xl" />
					</div>
					<div class="stat-title text-xs font-bold opacity-60">一次投产合格率 (FPY)</div>
					<div class="stat-value mt-1 text-2xl font-black text-primary">{fpyRate}%</div>
				</div>
			</div>
		</section>

		<!-- 3. Workspace Layout -->
		<div class="grid grid-cols-1 lg:grid-cols-[1fr_300px] gap-6 items-start">
			
			<!-- Left column: Tables -->
			<section class="card border-base-300 bg-base-100 border shadow-sm">
				<div class="card-body p-0">
					
					<!-- Tabs -->
					<div class="flex items-center justify-between border-b border-base-200 px-6 py-4 flex-wrap gap-4 bg-base-50/50">
						<div class="tabs tabs-boxed">
							<button 
								class="tab font-bold text-xs py-2 h-auto {activeTab === 'tasks' ? 'tab-active' : ''}"
								on:click={() => activeTab = "tasks"}
							>
								<Icon icon="mdi:factory" class="mr-1.5 text-sm" />
								待报工机台任务 ({plans.filter(p => p.status !== '已完成').length})
							</button>
							<button 
								class="tab font-bold text-xs py-2 h-auto {activeTab === 'history' ? 'tab-active' : ''}"
								on:click={() => activeTab = "history"}
							>
								<Icon icon="mdi:history" class="mr-1.5 text-sm" />
								历史报工流水 ({reportingLogs.length})
							</button>
						</div>

						<!-- Search filters based on active tab -->
						{#if activeTab === 'tasks'}
							<div class="relative w-full sm:w-64">
								<Icon icon="mdi:magnify" class="absolute left-3 top-2.5 text-base-content/40 text-sm" />
								<input 
									type="text" 
									placeholder="搜索任务编码、成品..." 
									class="input input-xs input-bordered w-full pl-8 h-8 rounded text-xs"
									bind:value={searchTask}
								/>
							</div>
						{:else}
							<div class="relative w-full sm:w-64">
								<Icon icon="mdi:magnify" class="absolute left-3 top-2.5 text-base-content/40 text-sm" />
								<input 
									type="text" 
									placeholder="搜索报工号、计划号、操作工..." 
									class="input input-xs input-bordered w-full pl-8 h-8 rounded text-xs"
									bind:value={searchHistory}
								/>
							</div>
						{/if}
					</div>

					<!-- Content block -->
					<div class="p-6">
						{#if activeTab === 'tasks'}
							<!-- Task Table -->
							<div class="overflow-x-auto w-full">
								<table class="table table-sm w-full border-collapse">
									<thead>
										<tr class="bg-base-200/50 text-xs">
											<th>计划编码</th>
											<th>成品物料</th>
											<th class="text-right">计划数量</th>
											<th>派工设备</th>
											<th>模具工装</th>
											<th>当前状态</th>
											<th class="text-center">操作</th>
										</tr>
									</thead>
									<tbody>
										{#each filteredTasks as plan}
											<tr class="hover:bg-base-200/20 {plan.status === '已完成' ? 'opacity-60 bg-base-100/50' : ''}">
												<td class="font-mono font-bold text-xs">{plan.plan_code}</td>
												<td>
													<div class="font-bold text-xs">{plan.material_name || '未知成品'}</div>
													<div class="text-[10px] text-base-content/50 font-mono mt-0.5">{plan.material_code || ''}</div>
												</td>
												<td class="text-right font-black text-xs">{plan.plan_qty} 件</td>
												<td>
													<span class="badge badge-sm badge-outline font-bold text-[10px]">{plan.equipment_name || plan.equipment_code || '未排机台'}</span>
												</td>
												<td>
													<div class="text-xs">{plan.tooling_name || plan.tooling_code || '-'}</div>
												</td>
												<td>
													<span class="badge badge-sm font-bold text-[10px] {
														plan.status === '已完成' ? 'badge-success' :
														plan.status === '已下发' ? 'badge-primary' :
														'badge-warning'
													}">{plan.status}</span>
												</td>
												<td class="text-center">
													{#if plan.status !== '已完成'}
														<button 
															class="btn btn-xs btn-primary font-bold shadow-sm"
															on:click={() => openReportingModal(plan)}
														>
															<Icon icon="mdi:clipboard-check-outline" class="mr-0.5" />
															进行报工
														</button>
													{:else}
														<span class="text-xs text-success font-semibold flex items-center justify-center gap-0.5">
															<Icon icon="mdi:check-circle" /> 已完工
														</span>
													{/if}
												</td>
											</tr>
										{/each}
										{#if filteredTasks.length === 0}
											<tr>
												<td colspan="7" class="text-center py-12 text-xs text-base-content/40">
													暂无待执行的机台日派工任务。
												</td>
											</tr>
										{/if}
									</tbody>
								</table>
							</div>
						{:else}
							<!-- History Table -->
							<div class="overflow-x-auto w-full">
								<table class="table table-sm w-full border-collapse">
									<thead>
										<tr class="bg-base-200/50 text-xs">
											<th>报工单号</th>
											<th>计划编码</th>
											<th>报工成品</th>
											<th class="text-right">合格数</th>
											<th class="text-right">不良数</th>
											<th class="text-right">合格率</th>
											<th>操作工</th>
											<th>报工时间</th>
											<th>备注</th>
										</tr>
									</thead>
									<tbody>
										{#each filteredHistory as log}
											{@const total = log.reported_qty + log.defect_qty}
											{@const rate = total > 0 ? ((log.reported_qty / total) * 100).toFixed(0) : '100'}
											<tr class="hover:bg-base-200/20">
												<td class="font-mono font-bold text-xs text-primary">{log.reporting_code}</td>
												<td class="font-mono text-xs">{log.plan_code}</td>
												<td>
													<div class="font-bold text-xs">{log.material_name || '未知'}</div>
													<div class="text-[9px] text-base-content/40 font-mono mt-0.5">{log.material_code || ''}</div>
												</td>
												<td class="text-right text-success font-black text-xs">{log.reported_qty} 件</td>
												<td class="text-right {log.defect_qty > 0 ? 'text-error font-bold' : 'text-base-content/30'} text-xs">
													{log.defect_qty} 件
												</td>
												<td class="text-right font-semibold text-xs {parseInt(rate) < 90 ? 'text-error' : parseInt(rate) < 100 ? 'text-warning' : 'text-success'}">
													{rate}%
												</td>
												<td>
													<span class="badge badge-sm badge-outline font-bold text-[10px]">{log.operator}</span>
												</td>
												<td class="text-xs opacity-75">{log.created_at.slice(5, 16)}</td>
												<td class="text-xs max-w-[120px] truncate" title={log.remark}>{log.remark || '-'}</td>
											</tr>
										{/each}
										{#if filteredHistory.length === 0}
											<tr>
												<td colspan="9" class="text-center py-12 text-xs text-base-content/40">
													暂无历史报工数据。
												</td>
											</tr>
										{/if}
									</tbody>
								</table>
							</div>
						{/if}
					</div>
				</div>
			</section>

			<!-- Right column: Guides / Help -->
			<aside class="space-y-6">
				<!-- Help info -->
				<section class="card border-base-300 bg-base-100 border shadow-sm">
					<div class="card-body p-5">
						<h4 class="font-black text-sm flex items-center gap-1.5 border-b pb-2 mb-3 text-base-content/85">
							<Icon icon="mdi:qrcode-scan" class="text-primary text-lg" />
							扫码枪工作指引
						</h4>
						<ul class="text-xs space-y-3 text-base-content/70 leading-relaxed list-decimal pl-4">
							<li>保持当前报工页面处于<strong>活动焦点</strong>状态。</li>
							<li>手持扫码枪对准工单/流转卡上的<strong>任务二维码</strong>进行扫码。</li>
							<li>页面检测到扫码后会自动定位机台任务，并直接弹窗。</li>
							<li><strong>无需鼠标</strong>：操作员根据现场任务结果录入良品及不良品数量。</li>
							<li>输完数量后，按<strong>回车键（Enter）</strong>即可瞬间提交报工并触发自动扣减和完工入库。</li>
						</ul>
					</div>
				</section>

				<!-- Machines list -->
				<section class="card border-base-300 bg-base-100 border shadow-sm">
					<div class="card-body p-5">
						<h4 class="font-black text-sm flex items-center gap-1.5 border-b pb-2 mb-3 text-base-content/85">
							<Icon icon="mdi:robot-industrial-outline" class="text-primary text-lg" />
							车间机台运行监控
						</h4>
						<div class="space-y-3">
							{#each equipments as eq}
								{@const activePlans = plans.filter(p => p.equipment_code === eq.equipment_code && p.status !== '已完成')}
								<div class="flex items-center justify-between p-2 rounded bg-base-200/40 text-xs">
									<div class="flex flex-col gap-0.5">
										<span class="font-bold">{eq.equipment_name}</span>
										<span class="font-mono text-[10px] opacity-50">{eq.equipment_code}</span>
									</div>
									<div class="text-right">
										{#if activePlans.length > 0}
											<span class="badge badge-warning badge-xs font-bold py-1 px-1.5 scale-90">有任务 ({activePlans.length})</span>
										{:else}
											<span class="badge badge-success badge-xs font-bold py-1 px-1.5 scale-90 opacity-70">就绪</span>
										{/if}
									</div>
								</div>
							{/each}
						</div>
					</div>
				</section>
			</aside>
		</div>
	</main>

	<!-- Toast notification -->
	{#if toastMsg}
		<div class="toast toast-top toast-center z-50">
			<div class="alert shadow-lg text-xs font-bold border rounded-lg {toastIsError ? 'alert-error' : 'alert-success'}">
				<Icon icon={toastIsError ? 'mdi:alert-octagon-outline' : 'mdi:checkbox-marked-circle-outline'} class="text-lg" />
				<span>{toastMsg}</span>
			</div>
		</div>
	{/if}

	<!-- 4. Interactive Reporting Modal -->
	{#if showModal && modalPlan}
		<div class="modal modal-open z-40 bg-black/40">
			<div class="modal-box max-w-lg border border-base-300">
				<!-- Modal Title -->
				<h3 class="font-black text-lg flex items-center gap-2 border-b pb-3 text-base-content">
					<Icon icon="mdi:clipboard-check" class="text-primary text-xl animate-pulse" />
					计划任务完工报工 - {modalPlan.plan_code}
				</h3>

				<!-- Form body -->
				<form on:submit|preventDefault={submitCompletionReport} class="py-4 space-y-4">
					
					<!-- Task basic metadata card -->
					<div class="grid grid-cols-2 gap-3 bg-base-200/50 p-3 rounded border border-base-200 text-xs">
						<div>
							<span class="opacity-50 block">成品物料</span>
							<strong class="text-sm font-black text-primary block mt-0.5">{modalPlan.material_name}</strong>
							<span class="font-mono opacity-50">{modalPlan.material_code}</span>
						</div>
						<div>
							<span class="opacity-50 block">派工机台 / 模具</span>
							<strong class="block text-xs font-bold mt-1 text-base-content/80">{modalPlan.equipment_name || modalPlan.equipment_code}</strong>
							<span class="block text-xs opacity-60 mt-0.5">{modalPlan.tooling_name || modalPlan.tooling_code}</span>
						</div>
					</div>

					<!-- Planned Quantity prompt -->
					<div class="alert bg-primary/5 text-primary text-xs border border-primary/20 p-2.5 rounded flex items-center gap-2">
						<Icon icon="mdi:information-outline" class="text-lg" />
						<span>此机台任务排产数量为: <strong>{modalPlan.plan_qty}</strong> 件，报工后系统将自动清空此排产计划的机台负荷。</span>
					</div>

					<!-- Input block -->
					<div class="grid grid-cols-2 gap-4">
						<div class="form-control">
							<!-- svelte-ignore a11y-label-has-associated-control -->
							<label class="label"><span class="label-text font-bold text-xs text-success">良品数量 (合格品) *</span></label>
							<input 
								type="number" 
								class="input input-bordered w-full font-black text-success focus:border-success focus:outline-success/30" 
								bind:value={goodQty} 
								min="0"
								required
							/>
						</div>
						<div class="form-control">
							<!-- svelte-ignore a11y-label-has-associated-control -->
							<label class="label"><span class="label-text font-bold text-xs text-error">不良品数量 *</span></label>
							<input 
								type="number" 
								class="input input-bordered w-full font-black text-error focus:border-error focus:outline-error/30" 
								bind:value={defectQty} 
								min="0"
								required
							/>
						</div>
					</div>

					<div class="grid grid-cols-2 gap-4">
						<div class="form-control">
							<!-- svelte-ignore a11y-label-has-associated-control -->
							<label class="label"><span class="label-text font-bold text-xs">报工人员/操作员姓名 *</span></label>
							<input 
								type="text" 
								placeholder="请输入报工操作工名字..."
								class="input input-bordered w-full font-bold text-sm" 
								bind:value={operator} 
								required
							/>
						</div>
						<div class="form-control">
							<!-- svelte-ignore a11y-label-has-associated-control -->
							<label class="label"><span class="label-text font-bold text-xs">报工备注说明 (选填)</span></label>
							<input 
								type="text" 
								placeholder="录入如不良原因等特殊备注..."
								class="input input-bordered w-full text-sm" 
								bind:value={remark} 
							/>
						</div>
					</div>

					<!-- Realtime BOM preview calculation panel -->
					<div class="card border border-base-200 bg-base-100 rounded-lg p-3 space-y-2">
						<h4 class="font-bold text-xs text-base-content/75 flex items-center justify-between border-b pb-1.5">
							<span class="flex items-center gap-1">
								<Icon icon="mdi:layers-triple-outline" class="text-primary text-sm" />
								本次报工预估耗料预览 (合格+不良共 { (parseInt(goodQty as any) || 0) + (parseInt(defectQty as any) || 0) } 件)
							</span>
							{#if isLoadingBomPreview}
								<span class="loading loading-spinner loading-xs text-primary scale-75"></span>
							{/if}
						</h4>
						
						<div class="overflow-x-auto max-h-28 text-[11px] leading-tight">
							<table class="table table-xs table-pin-rows">
								<thead>
									<tr class="text-base-content/50">
										<th>原料名称 / 编码</th>
										<th class="text-right">预计扣库</th>
										<th class="text-right">可用库存</th>
										<th>状态</th>
									</tr>
								</thead>
								<tbody>
									{#each bomPreviewList as bom}
										<tr>
											<td>
												<div class="font-bold">{bom.material_name}</div>
												<div class="text-[9px] opacity-50 font-mono">{bom.material_code}</div>
											</td>
											<td class="text-right font-bold text-base-content">{bom.required.toFixed(1)} {bom.unit}</td>
											<td class="text-right text-success">{bom.available.toFixed(1)} {bom.unit}</td>
											<td>
												{#if bom.short > 0}
													<span class="badge badge-error badge-xs scale-90">缺 {bom.short.toFixed(1)}</span>
												{:else}
													<span class="badge badge-success badge-xs scale-90">充足</span>
												{/if}
											</td>
										</tr>
									{/each}
									{#if bomPreviewList.length === 0}
										<tr>
											<td colspan="4" class="text-center opacity-40 py-2">无对应BOM条目，将使用通用扣料。</td>
										</tr>
									{/if}
								</tbody>
							</table>
						</div>
					</div>

					<!-- Actions -->
					<div class="modal-action border-t pt-3 flex gap-2">
						<button class="btn btn-outline btn-sm" type="button" on:click={closeModal} disabled={isSubmitting}>
							取消
						</button>
						<button class="btn btn-primary btn-sm px-6 font-bold shadow-sm" type="submit" disabled={isSubmitting}>
							{#if isSubmitting}
								<span class="loading loading-spinner loading-xs"></span>
								提交中...
							{:else}
								<Icon icon="mdi:checkbox-marked-circle-outline" class="text-base" />
								确认报工提交
							{/if}
						</button>
					</div>
				</form>
			</div>
		</div>
	{/if}
</div>
