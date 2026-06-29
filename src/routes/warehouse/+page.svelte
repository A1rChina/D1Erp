<script lang="ts">
	import { page } from "$app/stores";
	import Icon from "@iconify/svelte";
	import { onMount } from "svelte";

	// ========== Types ==========
	type MaterialArrival = {
		id: number;
		execution_code: string;
		material_code: string;
		material_name: string;
		required_qty: number;
		inbound_qty: number;
		estimated_arrival: string; // YYYY-MM-DD
		status: string; // 待催办, 在途, 部分到货, 已到货
		project_name?: string;
		customer_name?: string;
	};

	type DayBucket = {
		date: string; // YYYY-MM-DD
		label: string; // e.g. 6月11日 (周三)
		isToday: boolean;
		isPast: boolean;
		arrivals: MaterialArrival[];
		totalQty: number;
		arrivedQty: number;
		pendingQty: number;
	};

	type InboundRecord = {
		id: number;
		inbound_code: string;
		execution_code: string;
		material_code: string;
		material_name: string;
		inbound_qty: number;
		operator: string;
		created_at: string;
	};

	// ========== State ==========
	let allMaterials: MaterialArrival[] = [];
	let recentInbounds: InboundRecord[] = [];
	let search = "";
	let message = "";
	let messageType: "success" | "error" | "info" = "info";
	let isLoading = true;
	let viewMode: "calendar" | "list" = "calendar";

	// Calendar range: today ±14 days (4 weeks)
	let calendarDays: DayBucket[] = [];
	let selectedDayDate: string | null = null;
	let selectedDayBucket: DayBucket | null = null;

	// Inbound modal
	let isInboundModalOpen = false;
	let inboundMaterial: MaterialArrival | null = null;
	let inboundFormQty = 1;
	let inboundOperator = "仓管员";

	// ========== Computed ==========
	$: totalPending = allMaterials.filter((m) => getRemainingQty(m) > 0).length;
	$: totalInTransit = allMaterials.filter((m) => m.status === "在途").length;
	$: totalArrived = allMaterials.filter((m) => getRemainingQty(m) <= 0).length;
	$: totalMaterials = allMaterials.length;

	// Filter materials by search across multiple fields
	$: filteredMaterials = search.trim()
		? allMaterials.filter((m) =>
				[m.material_name, m.material_code, m.execution_code, m.project_name || "", m.customer_name || ""]
					.join(" ")
					.toLowerCase()
					.includes(search.trim().toLowerCase())
		  )
		: allMaterials;

	// ========== Lifecycle ==========
	onMount(async () => {
		buildCalendar();
		await fetchAllData();
		const urlSearch = $page.url.searchParams.get("search");
		if (urlSearch) {
			search = urlSearch;
			viewMode = "list";
		}
	});

	function buildCalendar() {
		const today = new Date();
		today.setHours(0, 0, 0, 0);
		const days: DayBucket[] = [];
		const weekDayNames = ["日", "一", "二", "三", "四", "五", "六"];

		for (let i = -3; i <= 20; i++) {
			const d = new Date(today);
			d.setDate(today.getDate() + i);
			const dateStr = d.toISOString().slice(0, 10);
			const month = d.getMonth() + 1;
			const day = d.getDate();
			const weekDay = weekDayNames[d.getDay()];
			const isToday = i === 0;
			const isPast = i < 0;

			days.push({
				date: dateStr,
				label: `${month}月${day}日 (周${weekDay})`,
				isToday,
				isPast,
				arrivals: [],
				totalQty: 0,
				arrivedQty: 0,
				pendingQty: 0
			});
		}
		calendarDays = days;
	}

	function populateCalendar(materials: MaterialArrival[]) {
		// Reset
		calendarDays = calendarDays.map((day) => ({
			...day,
			arrivals: [],
			totalQty: 0,
			arrivedQty: 0,
			pendingQty: 0
		}));

		// Assign materials to their arrival dates
		materials.forEach((mat) => {
			if (!mat.estimated_arrival) return;
			const dayIdx = calendarDays.findIndex((d) => d.date === mat.estimated_arrival);
			if (dayIdx !== -1) {
				calendarDays[dayIdx].arrivals.push(mat);
				calendarDays[dayIdx].totalQty += mat.required_qty;
				if (getRemainingQty(mat) <= 0) {
					calendarDays[dayIdx].arrivedQty += mat.inbound_qty;
				} else {
					calendarDays[dayIdx].pendingQty += getRemainingQty(mat);
				}
			}
		});

		// Force reactivity
		calendarDays = [...calendarDays];

		// If a day was selected, refresh it
		if (selectedDayDate) {
			selectedDayBucket = calendarDays.find((d) => d.date === selectedDayDate) || null;
		}
	}

	async function fetchAllData() {
		isLoading = true;
		try {
			const res = await fetch("/api/customer-orders?type=all_warehouse_data");
			if (res.ok) {
				const json = (await res.json()) as {
					success: boolean;
					data: { materials: MaterialArrival[]; inbounds: InboundRecord[] };
				};
				if (json.success) {
					allMaterials = json.data.materials;
					recentInbounds = json.data.inbounds;
					// Sort recent inbounds by created_at desc
					recentInbounds.sort((a, b) => b.created_at.localeCompare(a.created_at));
					recentInbounds = recentInbounds.slice(0, 20); // keep top 20
					populateCalendar(allMaterials);
				}
			}
		} catch (err) {
			showMessage("获取仓库数据失败，请重试。", "error");
		} finally {
			isLoading = false;
		}
	}

	function selectDay(day: DayBucket) {
		if (selectedDayDate === day.date) {
			selectedDayDate = null;
			selectedDayBucket = null;
		} else {
			selectedDayDate = day.date;
			selectedDayBucket = day;
		}
	}

	function openInboundModal(material: MaterialArrival) {
		const remainingQty = getRemainingQty(material);
		if (remainingQty <= 0) {
			showMessage("该物料已收齐，无需继续入库。", "info");
			return;
		}
		inboundMaterial = material;
		inboundFormQty = remainingQty;
		isInboundModalOpen = true;
	}

	async function submitInbound() {
		if (!inboundMaterial) return;
		const remainingQty = getRemainingQty(inboundMaterial);
		if (!inboundFormQty || inboundFormQty <= 0) {
			showMessage("请填写本次接收数量。", "error");
			return;
		}
		if (inboundFormQty > remainingQty) {
			showMessage(`本次接收数量不能超过未清数量 ${remainingQty}。`, "error");
			return;
		}
		try {
			const res = await fetch("/api/customer-orders/inbound", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					execution_code: inboundMaterial.execution_code,
					material_code: inboundMaterial.material_code,
					inbound_qty: inboundFormQty,
					operator: inboundOperator
				})
			});
			if (res.ok) {
				const json = (await res.json()) as { success: boolean; inbound_code: string };
				if (json.success) {
					isInboundModalOpen = false;
					showMessage(`物料入库成功！入库单号: ${json.inbound_code}`, "success");
					recentInbounds = [];
					await fetchAllData();
				}
			}
		} catch (err) {
			showMessage("入库操作失败，请重试。", "error");
		}
	}

	async function updateStatus(material: MaterialArrival, newStatus: string) {
		try {
			const res = await fetch("/api/customer-orders", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					execution_code: material.execution_code,
					material_code: material.material_code,
					status: newStatus,
					estimated_arrival: material.estimated_arrival
				})
			});
			if (res.ok) {
				await fetchAllData();
			}
		} catch (err) {
			showMessage("状态更新失败。", "error");
		}
	}

	async function updateArrivalDate(material: MaterialArrival, newDate: string) {
		try {
			const res = await fetch("/api/customer-orders", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					execution_code: material.execution_code,
					material_code: material.material_code,
					status: material.status,
					estimated_arrival: newDate
				})
			});
			if (res.ok) {
				await fetchAllData();
			}
		} catch (err) {
			showMessage("日期更新失败。", "error");
		}
	}

	function showMessage(msg: string, type: "success" | "error" | "info" = "info") {
		message = msg;
		messageType = type;
		setTimeout(() => (message = ""), 4500);
	}

	function getStatusBadgeClass(status: string) {
		if (status === "已到货") return "badge-success";
		if (status === "在途" || status === "部分到货") return "badge-warning";
		return "badge-ghost";
	}

	function getStatusIcon(status: string) {
		if (status === "已到货") return "mdi:check-circle";
		if (status === "在途" || status === "部分到货") return "mdi:truck-delivery-outline";
		return "mdi:clock-outline";
	}

	function getRemainingQty(material: MaterialArrival) {
		return Math.max(0, Number(material.required_qty || 0) - Number(material.inbound_qty || 0));
	}

	// Today's date as YYYY-MM-DD
	const todayStr = new Date().toISOString().slice(0, 10);
</script>

<svelte:head>
	<title>仓库收货日历 | D1 Manager</title>
</svelte:head>

<div class="min-h-full bg-base-200/50">
	<!-- Top Header -->
	<section class="border-base-300 bg-base-100 border-b">
		<div class="mx-auto flex max-w-7xl flex-col gap-4 px-6 py-5 lg:flex-row lg:items-end lg:justify-between">
			<div>
				<div class=" flex items-center gap-3">
					<div class="bg-primary/10 text-primary rounded-lg p-3">
						<Icon icon="mdi:calendar-check" class="text-2xl" />
					</div>
					<div>
						<h1 class="text-3xl font-black tracking-normal">仓库收货日历</h1>
						<p class="text-base-content/65 mt-1 text-sm">按日期浏览预计到货物料，进行在途管理与仓库入库接收操作。</p>
					</div>
				</div>
			</div>

			<div class="flex items-center gap-3">
				<!-- View Mode Toggle -->
				<div class="join border border-base-300">
					<button
						class="join-item btn btn-sm {viewMode === 'calendar' ? 'btn-primary' : 'btn-ghost'}"
						on:click={() => (viewMode = "calendar")}
					>
						<Icon icon="mdi:calendar-month" class="text-base" />
						日历视图
					</button>
					<button
						class="join-item btn btn-sm {viewMode === 'list' ? 'btn-primary' : 'btn-ghost'}"
						on:click={() => (viewMode = "list")}
					>
						<Icon icon="mdi:format-list-bulleted" class="text-base" />
						列表视图
					</button>
				</div>
				<button class="btn btn-ghost btn-sm border border-base-300" on:click={fetchAllData}>
					<Icon icon="mdi:refresh" class="text-lg" />
					刷新
				</button>
			</div>
		</div>
	</section>

	<main class="mx-auto max-w-[1600px] space-y-6 px-6 py-6">
		<!-- Summary Cards -->
		<section class="grid grid-cols-2 gap-4 sm:grid-cols-4">
			<div class="stats border-base-300 bg-base-100 border shadow-sm">
				<div class="stat py-4">
					<div class="stat-figure text-base-content/30">
						<Icon icon="mdi:package-variant-closed" class="text-2xl" />
					</div>
					<div class="stat-title text-xs font-bold opacity-60">物料总数</div>
					<div class="stat-value mt-1 text-2xl font-black">{totalMaterials}</div>
				</div>
			</div>
			<div class="stats border-base-300 bg-base-100 border shadow-sm">
				<div class="stat py-4">
					<div class="stat-figure text-warning">
						<Icon icon="mdi:truck-delivery-outline" class="text-2xl" />
					</div>
					<div class="stat-title text-xs font-bold opacity-60">在途物料</div>
					<div class="stat-value mt-1 text-2xl font-black text-warning">{totalInTransit}</div>
				</div>
			</div>
			<div class="stats border-base-300 bg-base-100 border shadow-sm">
				<div class="stat py-4">
					<div class="stat-figure text-error">
						<Icon icon="mdi:clock-alert-outline" class="text-2xl" />
					</div>
					<div class="stat-title text-xs font-bold opacity-60">待催办</div>
					<div class="stat-value mt-1 text-2xl font-black text-error">{totalPending}</div>
				</div>
			</div>
			<div class="stats border-base-300 bg-base-100 border shadow-sm">
				<div class="stat py-4">
					<div class="stat-figure text-success">
						<Icon icon="mdi:warehouse" class="text-2xl" />
					</div>
					<div class="stat-title text-xs font-bold opacity-60">已到货入库</div>
					<div class="stat-value mt-1 text-2xl font-black text-success">{totalArrived}</div>
				</div>
			</div>
		</section>

		<!-- Notification -->
		{#if message}
			<div
				class="alert shadow-sm py-3 text-sm flex items-center justify-between {messageType === 'success'
					? 'alert-success'
					: messageType === 'error'
						? 'alert-error'
						: 'alert-info'}"
			>
				<div class="flex items-center gap-2">
					<Icon
						icon={messageType === "success" ? "mdi:check-circle" : messageType === "error" ? "mdi:alert-circle" : "mdi:information"}
						class="text-lg"
					/>
					<span>{message}</span>
				</div>
				<button class="btn btn-ghost btn-xs btn-square" on:click={() => (message = "")}>
					<Icon icon="mdi:close" />
				</button>
			</div>
		{/if}

		{#if isLoading}
			<div class="card border-base-300 bg-base-100 border shadow-sm flex h-64 flex-col items-center justify-center gap-3">
				<span class="loading loading-spinner loading-lg text-primary"></span>
				<span class="text-base-content/50 text-sm">正在加载仓库物料数据...</span>
			</div>
		{:else if viewMode === "calendar"}
			<!-- ==================== CALENDAR VIEW ==================== -->
			<div class="grid grid-cols-1 xl:grid-cols-[1fr_400px] gap-6">
				<!-- Calendar Strip -->
				<section class="card border-base-300 bg-base-100 border shadow-sm overflow-hidden">
					<div class="border-base-300 bg-base-200/30 flex items-center justify-between border-b px-5 py-4">
						<div>
							<h2 class="text-lg font-bold flex items-center gap-2">
								<Icon icon="mdi:calendar-today" class="text-primary" />
								物料到货日历
							</h2>
							<p class="text-base-content/50 text-xs mt-0.5">按照预计到货日期显示物料汇总，点击日期查看详情</p>
						</div>
						<div class="badge badge-primary badge-sm font-mono">今天: {todayStr}</div>
					</div>

					<div class="overflow-x-auto p-4">
						<!-- Date row strip -->
						<div class="flex gap-2 min-w-max pb-2">
							{#each calendarDays as day}
								<button
									class="flex flex-col items-center rounded-xl border-2 transition-all duration-150 cursor-pointer min-w-[90px] p-2 gap-1
										{selectedDayDate === day.date
										? 'border-primary bg-primary/10 shadow-md'
										: day.isToday
											? 'border-primary/40 bg-primary/5'
											: day.isPast
												? 'border-base-200 bg-base-200/30 opacity-60'
												: 'border-base-200 bg-base-100 hover:border-primary/40 hover:bg-base-200/30'}"
									on:click={() => selectDay(day)}
								>
									<!-- Date label -->
									<div class="text-[10px] font-semibold text-base-content/60 leading-tight">
										{day.label.split(" ")[0]}
									</div>
									<div class="text-[10px] text-base-content/40">
										{day.label.split(" ")[1] || ""}
									</div>

									{#if day.isToday}
										<div class="badge badge-primary badge-xs mt-0.5">今天</div>
									{/if}

									<!-- Arrival indicators -->
									{#if day.arrivals.length > 0}
										<div class="mt-1 space-y-0.5 w-full">
											{#if day.pendingQty > 0}
												<div class="flex items-center justify-between bg-warning/15 rounded px-1.5 py-0.5">
													<Icon icon="mdi:truck-delivery-outline" class="text-warning text-xs" />
													<span class="text-[9px] font-bold text-warning">{day.pendingQty}件待收</span>
												</div>
											{/if}
											{#if day.arrivedQty > 0}
												<div class="flex items-center justify-between bg-success/15 rounded px-1.5 py-0.5">
													<Icon icon="mdi:check-circle" class="text-success text-xs" />
													<span class="text-[9px] font-bold text-success">{day.arrivedQty}件已收</span>
												</div>
											{/if}
											<div class="text-[9px] text-center text-base-content/50 mt-0.5">
												{day.arrivals.length} 项物料
											</div>
										</div>
									{:else}
										<div class="text-[9px] text-base-content/25 mt-2">无到货</div>
									{/if}
								</button>
							{/each}
						</div>
					</div>
				</section>

				<!-- Day Detail Panel -->
				<section class="card border-base-300 bg-base-100 border shadow-sm overflow-hidden flex flex-col min-h-[400px]">
					{#if selectedDayBucket}
						<div class="border-base-300 bg-base-200/30 border-b px-5 py-4 shrink-0">
							<div class="flex items-start justify-between">
								<div>
									<h2 class="font-bold text-base flex items-center gap-1.5">
										<Icon icon="mdi:calendar-clock" class="text-primary text-lg" />
										{selectedDayBucket.label}
									</h2>
									<div class="text-xs text-base-content/50 mt-1">
										共 {selectedDayBucket.arrivals.length} 项物料，合计需收 {selectedDayBucket.totalQty} 件
									</div>
								</div>
								<button
									class="btn btn-ghost btn-xs btn-square"
									on:click={() => { selectedDayDate = null; selectedDayBucket = null; }}
									title="关闭"
								>
									<Icon icon="mdi:close" />
								</button>
							</div>
						</div>

						<div class="flex-1 overflow-y-auto p-4 space-y-3">
							{#if selectedDayBucket.arrivals.length === 0}
								<div class="text-base-content/40 py-16 text-center text-xs">
									<Icon icon="mdi:package-variant-closed" class="text-3xl mx-auto opacity-25 mb-2" />
									<p>该日期暂无到货计划</p>
								</div>
							{:else}
								{#each selectedDayBucket.arrivals as mat}
									<div
										class="border border-base-300 rounded-box p-3 space-y-2.5 hover:shadow-sm transition bg-base-100"
									>
										<!-- Header -->
										<div class="flex items-start justify-between gap-2">
											<div class="min-w-0">
												<div class="font-bold text-xs truncate">{mat.material_name}</div>
												<div class="font-mono text-[10px] text-primary opacity-75">{mat.material_code}</div>
												<div class="text-[10px] text-base-content/45 mt-0.5">
													{mat.project_name || mat.execution_code} · {mat.customer_name || ""}
												</div>
											</div>
											<span class="badge badge-xs font-semibold {getStatusBadgeClass(getRemainingQty(mat) <= 0 ? '已到货' : mat.status)} shrink-0">
												{getRemainingQty(mat) <= 0 ? '已到货' : mat.status === '已到货' ? '待确认' : mat.status}
											</span>
										</div>

										<!-- Qty bar -->
										<div class="grid grid-cols-3 text-center text-[10px] bg-base-200/40 rounded-lg p-2">
											<div>
												<div class="text-base-content/50">需收</div>
												<div class="font-bold text-xs">{mat.required_qty}</div>
											</div>
											<div>
												<div class="text-base-content/50">已收</div>
												<div class="font-bold text-xs text-success">{mat.inbound_qty}</div>
											</div>
											<div>
												<div class="text-base-content/50">待收</div>
												<div class="font-bold text-xs text-warning">{getRemainingQty(mat)}</div>
											</div>
										</div>

										<!-- Actions -->
										{#if getRemainingQty(mat) > 0}
											<div class="flex items-center gap-2">
												<button
													class="btn btn-primary btn-xs flex-1"
													on:click={() => openInboundModal(mat)}
												>
													<Icon icon="mdi:warehouse" class="text-xs" />
													确认收货入库
												</button>
												{#if mat.status === "待催办"}
													<button
														class="btn btn-warning btn-xs btn-outline"
														on:click={() => updateStatus(mat, "在途")}
													>
														<Icon icon="mdi:truck-delivery-outline" class="text-xs" />
														标记在途
													</button>
												{/if}
											</div>
										{:else}
											<div class="text-[10px] text-success font-semibold flex items-center gap-1">
												<Icon icon="mdi:check-circle" class="text-sm" />
												物料已全部到货入库
											</div>
										{/if}
									</div>
								{/each}
							{/if}
						</div>
					{:else}
						<div class="flex-1 flex flex-col items-center justify-center text-base-content/40 p-8 text-center">
							<Icon icon="mdi:calendar-search" class="text-5xl opacity-20 mb-3" />
							<p class="text-sm font-medium">点击日历中的任意日期</p>
							<p class="text-[11px] opacity-75 mt-1">即可查看该日预计到货的物料清单和接收操作</p>
						</div>
					{/if}
				</section>
			</div>

			<!-- Today's arrivals highlight + Recent inbounds -->
			<div class="grid grid-cols-1 xl:grid-cols-2 gap-6">
				<!-- Today's arrivals highlight -->
				<section class="card border-base-300 bg-base-100 border shadow-sm overflow-hidden">
					<div class="border-base-300 bg-base-200/30 flex items-center justify-between border-b px-5 py-4">
						<div>
							<h2 class="text-base font-bold flex items-center gap-2">
								<Icon icon="mdi:calendar-today" class="text-primary" />
								今日到货计划
							</h2>
							<p class="text-base-content/50 text-xs mt-0.5">
								{calendarDays.find((d) => d.isToday)?.arrivals.length ?? 0} 项物料预计今日到货
							</p>
						</div>
					</div>
					<div class="overflow-y-auto max-h-72 p-4 space-y-2">
						{#if (calendarDays.find((d) => d.isToday)?.arrivals.length ?? 0) === 0}
							<div class="text-base-content/35 text-xs text-center py-8">
								<Icon icon="mdi:sun-clock-outline" class="text-3xl mx-auto opacity-25 mb-2" />
								<p>今日暂无计划到货物料</p>
							</div>
						{:else}
							{#each calendarDays.find((d) => d.isToday)?.arrivals ?? [] as mat}
								<div class="flex items-center justify-between border border-base-200 rounded-lg px-3 py-2 hover:bg-base-200/25 transition">
									<div class="min-w-0 flex-1">
										<div class="font-bold text-xs truncate">{mat.material_name}</div>
										<div class="text-[10px] text-base-content/50 font-mono">{mat.material_code}</div>
									</div>
									<div class="flex items-center gap-2 ml-2">
										<span class="text-xs font-bold">{mat.required_qty}件</span>
										<span class="badge badge-xs {getStatusBadgeClass(getRemainingQty(mat) <= 0 ? '已到货' : mat.status)}">{getRemainingQty(mat) <= 0 ? '已到货' : mat.status}</span>
										{#if getRemainingQty(mat) > 0}
											<button class="btn btn-primary btn-xs btn-square" on:click={() => openInboundModal(mat)} title="入库">
												<Icon icon="mdi:warehouse" class="text-xs" />
											</button>
										{/if}
									</div>
								</div>
							{/each}
						{/if}
					</div>
				</section>

				<!-- Recent inbound records -->
				<section class="card border-base-300 bg-base-100 border shadow-sm overflow-hidden">
					<div class="border-base-300 bg-base-200/30 flex items-center gap-2 border-b px-5 py-4">
						<Icon icon="mdi:history" class="text-base-content/50" />
						<h2 class="text-base font-bold">最近入库记录</h2>
					</div>
					<div class="overflow-y-auto max-h-72 divide-y divide-base-200">
						{#if recentInbounds.length === 0}
							<div class="text-base-content/35 text-xs text-center py-8">
								<Icon icon="mdi:history" class="text-3xl mx-auto opacity-25 mb-2" />
								<p>暂无入库记录</p>
							</div>
						{:else}
							{#each recentInbounds as ib}
								<div class="flex items-center justify-between px-4 py-2.5 hover:bg-base-200/20 transition font-mono">
									<div class="min-w-0 flex-1">
										<div class="text-[10px] font-bold text-primary truncate">{ib.inbound_code}</div>
										<div class="text-[10px] text-base-content/55 truncate">
											{ib.material_name} · {ib.execution_code}
										</div>
										<div class="text-[9px] text-base-content/35">{ib.created_at}</div>
									</div>
									<div class="text-right ml-2 shrink-0">
										<div class="font-bold text-success text-xs">+{ib.inbound_qty}件</div>
										<div class="text-[9px] text-base-content/45">{ib.operator}</div>
									</div>
								</div>
							{/each}
						{/if}
					</div>
				</section>
			</div>
		{:else}
			<!-- ==================== LIST VIEW ==================== -->
			<section class="card border-base-300 bg-base-100 border shadow-sm overflow-hidden">
				<div class="border-base-300 bg-base-200/30 flex items-center justify-between border-b px-5 py-4">
					<div>
						<h2 class="text-lg font-bold">全量物料到货台账</h2>
						<p class="text-base-content/50 text-xs mt-0.5">所有在催及在途物料汇总，按预计到货日期排列</p>
					</div>
					<label class="input input-bordered input-sm flex items-center gap-2 w-64">
						<Icon icon="mdi:magnify" class="text-base-content/45 text-base" />
						<input class="grow" type="search" placeholder="搜索物料、执行单..." bind:value={search} />
					</label>
				</div>

				<div class="overflow-x-auto">
					{#if filteredMaterials.length === 0}
						<div class="text-base-content/50 py-16 text-center text-sm">
							<Icon icon="mdi:package-variant" class="text-3xl mx-auto opacity-25 mb-2" />
							<p>暂无匹配物料</p>
						</div>
					{:else}
						<table class="table table-sm table-zebra w-full">
							<thead class="bg-base-200/60 text-base-content/80">
								<tr>
									<th class="pl-5 py-3">物料名称 / 编码</th>
									<th>执行单</th>
									<th>项目 / 客户</th>
									<th class="text-center">预计到货日期</th>
									<th class="text-right">需收数量</th>
									<th class="text-right">已收数量</th>
									<th class="text-center">状态</th>
									<th class="text-center">操作</th>
								</tr>
							</thead>
							<tbody class="divide-y divide-base-200">
								{#each filteredMaterials.sort((a, b) => (a.estimated_arrival || "").localeCompare(b.estimated_arrival || "")) as mat}
									<tr class="hover:bg-base-200/25 transition {mat.estimated_arrival === todayStr ? 'bg-primary/5' : ''}">
										<td class="pl-5">
											<div class="font-bold text-xs">{mat.material_name}</div>
											<div class="font-mono text-[10px] text-primary opacity-75">{mat.material_code}</div>
										</td>
										<td class="font-mono text-[10px] text-base-content/65">{mat.execution_code}</td>
										<td>
											<div class="text-xs">{mat.project_name || "-"}</div>
											<div class="text-[10px] text-base-content/45">{mat.customer_name || "-"}</div>
										</td>
										<td class="text-center">
											<input
												type="date"
												class="input input-bordered input-xs text-xs w-32 text-center"
												value={mat.estimated_arrival || ""}
												disabled={getRemainingQty(mat) <= 0}
												on:change={(e) => updateArrivalDate(mat, (e.target as HTMLInputElement).value)}
											/>
										</td>
										<td class="text-right font-bold text-xs">{mat.required_qty}</td>
										<td class="text-right font-bold text-xs text-success">{mat.inbound_qty}</td>
										<td class="text-center">
											{#if getRemainingQty(mat) > 0}
												<select
													class="select select-bordered select-xs text-xs w-24"
													value={mat.status}
													on:change={(e) => updateStatus(mat, (e.target as HTMLSelectElement).value)}
												>
													<option value="待催办">待催办</option>
													<option value="在途">在途</option>
													<option value="部分到货" disabled>部分到货</option>
													<option value="已到货" disabled>已到货</option>
												</select>
											{:else}
												<span class="badge badge-success badge-xs font-semibold">已到货</span>
											{/if}
										</td>
										<td class="text-center">
											{#if getRemainingQty(mat) > 0}
												<button
													class="btn btn-primary btn-xs"
													on:click={() => openInboundModal(mat)}
												>
													<Icon icon="mdi:warehouse" class="text-xs" />
													入库
												</button>
											{:else}
												<span class="text-[10px] text-success font-semibold flex items-center justify-center gap-0.5">
													<Icon icon="mdi:check-circle" class="text-xs" />
													完成
												</span>
											{/if}
										</td>
									</tr>
								{/each}
							</tbody>
						</table>
					{/if}
				</div>
			</section>
		{/if}
	</main>
</div>

<!-- Inbound Confirmation Modal -->
{#if isInboundModalOpen && inboundMaterial}
	<div class="modal modal-open">
		<div class="modal-box max-w-sm">
			<h3 class="font-bold text-lg flex items-center gap-2">
				<Icon icon="mdi:warehouse" class="text-primary" />
				确认入库接收
			</h3>
			<p class="py-2 text-xs text-base-content/60">
				将针对执行单
				<span class="font-bold font-mono text-base-content/80">{inboundMaterial.execution_code}</span>
				进行物料到货入库操作。
			</p>

			<div class="space-y-3 py-3">
				<!-- Material info -->
				<div class="bg-base-200/50 rounded-box p-3 space-y-1">
					<div class="font-bold text-sm">{inboundMaterial.material_name}</div>
					<div class="font-mono text-xs text-primary">{inboundMaterial.material_code}</div>
					<div class="grid grid-cols-3 text-[10px] mt-2 text-center">
						<div>
							<div class="text-base-content/50">总需求</div>
							<div class="font-bold">{inboundMaterial.required_qty}</div>
						</div>
						<div>
							<div class="text-base-content/50">已入库</div>
							<div class="font-bold text-success">{inboundMaterial.inbound_qty}</div>
						</div>
						<div>
							<div class="text-base-content/50">未清数</div>
							<div class="font-bold text-warning">{getRemainingQty(inboundMaterial)}</div>
						</div>
					</div>
				</div>

				<div class="grid grid-cols-2 gap-3">
					<div class="form-control">
						<label class="label py-1" for="wh-inbound-qty">
							<span class="label-text text-xs font-bold">本次接收数量 <span class="text-error">*</span></span>
						</label>
						<input
							id="wh-inbound-qty"
							type="number"
							min="1"
							max={getRemainingQty(inboundMaterial)}
							class="input input-bordered input-sm font-bold text-success"
							bind:value={inboundFormQty}
						/>
					</div>
					<div class="form-control">
						<label class="label py-1" for="wh-operator">
							<span class="label-text text-xs">仓管经办人</span>
						</label>
						<input
							id="wh-operator"
							type="text"
							class="input input-bordered input-sm"
							bind:value={inboundOperator}
						/>
					</div>
				</div>
			</div>

			<div class="modal-action">
				<button class="btn btn-sm btn-ghost" on:click={() => (isInboundModalOpen = false)}>取消</button>
				<button class="btn btn-sm btn-primary" disabled={inboundFormQty <= 0 || inboundFormQty > getRemainingQty(inboundMaterial)} on:click={submitInbound}>
					<Icon icon="mdi:check" class="text-sm" />
					确认入库
				</button>
			</div>
		</div>
	</div>
{/if}
