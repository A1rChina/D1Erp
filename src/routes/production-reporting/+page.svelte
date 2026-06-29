<script lang="ts">
	import Icon from "@iconify/svelte";
	import jsQR from "jsqr";
	import { onDestroy, onMount } from "svelte";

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
		reported_qty?: number;
		defect_qty?: number;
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
		defect_code?: string;
		defect_status?: string;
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
	let videoEl: HTMLVideoElement | null = null;
	let scannerStream: MediaStream | null = null;
	let scannerFrameId: number | null = null;
	let scannerCanvas: HTMLCanvasElement | null = null;
	let scannerContext: CanvasRenderingContext2D | null = null;
	let barcodeDetector: any = null;
	let scanEngine = "";
	let isCameraScanning = false;
	let isCameraStarting = false;
	let hasTorch = false;
	let isTorchOn = false;
	let torchStatus = "";
	let cameraError = "";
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

	// Defect detail modal state
	let showDefectDetailModal = false;
	let selectedDefectLog: ReportingLog | null = null;

	function openDefectDetailModal(log: ReportingLog) {
		selectedDefectLog = log;
		showDefectDetailModal = true;
	}

	function closeDefectDetailModal() {
		showDefectDetailModal = false;
		selectedDefectLog = null;
	}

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
	});

	onDestroy(() => {
		stopCameraScan();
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

	function normalizeFlowCardCode(raw: string) {
		const value = raw.trim();
		if (!value) return "";

		try {
			const url = new URL(value);
			return (
				url.searchParams.get("plan_code") ||
				url.searchParams.get("plan") ||
				url.searchParams.get("code") ||
				url.pathname.split("/").filter(Boolean).pop() ||
				value
			);
		} catch {
			const matched = value.match(/PLN-\d{8}-\d{3}/i);
			return matched ? matched[0] : value;
		}
	}

	async function startCameraScan() {
		if (isCameraStarting || isCameraScanning) return;
		cameraError = "";
		torchStatus = "";
		scanEngine = "";
		hasTorch = false;
		isTorchOn = false;

		if (!navigator.mediaDevices?.getUserMedia) {
			cameraError = "当前浏览器不支持摄像头调用，请改用 PDA 扫码或手动输入计划号。";
			showToast(cameraError, true);
			return;
		}

		const Detector = (window as any).BarcodeDetector;

		isCameraStarting = true;
		try {
			if (Detector) {
				barcodeDetector =
					barcodeDetector ||
					new Detector({
						formats: ["qr_code", "code_128", "code_39", "ean_13", "ean_8", "data_matrix"]
					});
				scanEngine = "原生二维码/条码识别";
			} else {
				barcodeDetector = null;
				scanEngine = "兼容二维码识别";
			}

			scannerStream = await navigator.mediaDevices.getUserMedia({
				video: { facingMode: { ideal: "environment" } },
				audio: false
			});
			await enableTorchIfAvailable(scannerStream);
			isCameraScanning = true;

			await tickCameraVideo();
			scanCameraFrame();
		} catch (err: any) {
			stopCameraScan();
			cameraError = err?.name === "NotAllowedError"
				? "摄像头权限被拒绝，请允许浏览器访问摄像头后重试。"
				: "摄像头启动失败：" + (err?.message || "未知错误");
			showToast(cameraError, true);
		} finally {
			isCameraStarting = false;
		}
	}

	async function enableTorchIfAvailable(stream: MediaStream) {
		const videoTrack = stream.getVideoTracks()[0];
		const capabilities = (videoTrack?.getCapabilities?.() || {}) as any;
		hasTorch = Boolean(capabilities.torch);

		if (!videoTrack || !hasTorch) {
			torchStatus = "当前摄像头未检测到闪光灯，使用普通扫码模式。";
			return;
		}

		try {
			await videoTrack.applyConstraints({
				advanced: [{ torch: true } as any]
			} as any);
			isTorchOn = true;
			torchStatus = "已自动打开闪光灯。";
		} catch (err) {
			isTorchOn = false;
			torchStatus = "检测到闪光灯，但浏览器未允许自动开启。";
			console.warn("Camera torch enable failed", err);
		}
	}

	async function tickCameraVideo() {
		await new Promise((resolve) => setTimeout(resolve, 0));
		if (videoEl && scannerStream) {
			videoEl.srcObject = scannerStream;
			await videoEl.play();
		}
	}

	function stopCameraScan() {
		if (scannerFrameId !== null) {
			cancelAnimationFrame(scannerFrameId);
			scannerFrameId = null;
		}
		scannerStream?.getTracks().forEach((track) => track.stop());
		scannerStream = null;
		if (videoEl) videoEl.srcObject = null;
		isCameraScanning = false;
		hasTorch = false;
		isTorchOn = false;
		scanEngine = "";
	}

	async function scanCameraFrame() {
		if (!isCameraScanning || !videoEl) return;

		try {
			const width = videoEl.videoWidth;
			const height = videoEl.videoHeight;
			if (width > 0 && height > 0) {
				scannerCanvas = scannerCanvas || document.createElement("canvas");
				scannerCanvas.width = width;
				scannerCanvas.height = height;
				scannerContext = scannerContext || scannerCanvas.getContext("2d");
				scannerContext?.drawImage(videoEl, 0, 0, width, height);

				let rawValue = "";
				if (barcodeDetector) {
					const codes = await barcodeDetector.detect(scannerCanvas);
					rawValue = codes?.[0]?.rawValue?.trim() || "";
				} else if (scannerContext) {
					const imageData = scannerContext.getImageData(0, 0, width, height);
					rawValue = jsQR(imageData.data, width, height, { inversionAttempts: "dontInvert" })?.data?.trim() || "";
				}

				if (rawValue) {
					scanInput = rawValue;
					stopCameraScan();
					handleFlowCardSubmit();
					return;
				}
			}
		} catch (err) {
			console.warn("Camera barcode scan failed", err);
		}

		scannerFrameId = requestAnimationFrame(scanCameraFrame);
	}

	// Mobile/PDA flow-card scan handler
	function handleFlowCardSubmit() {
		const code = normalizeFlowCardCode(scanInput);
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
				return;
			}
			openReportingModal(matchedPlan);
			showToast("流转卡识别成功：已载入计划单 " + matchedPlan.plan_code);
		} else {
			// Look if it is already completed in history
			const completedLog = reportingLogs.find((l) => l.plan_code.toLowerCase() === code.toLowerCase());
			if (completedLog) {
				showToast(`计划单 [${completedLog.plan_code}] 已于 ${completedLog.created_at.slice(5,16)} 完成报工！良品:${completedLog.reported_qty}, 不良:${completedLog.defect_qty}`, true);
			} else {
				showToast("未找到该流转卡对应的排产计划，请确认二维码或计划号是否正确", true);
			}
		}
	}

	function openReportingModal(plan: Plan) {
		modalPlan = plan;
		// Calculate remaining quantity to report
		const remaining = Math.max(0, plan.plan_qty - (plan.reported_qty || 0));
		goodQty = remaining; // Default qualified qty to remaining qty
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
	<title>移动生产报工工作台 | D1 Manager</title>
</svelte:head>

<div class="min-h-full bg-base-200/50 pb-12">
	
	<!-- Top breadcrumbs and headers -->
	<section class="border-base-300 bg-base-100 border-b">
		<div class="mx-auto flex max-w-7xl flex-col gap-4 px-6 py-5 lg:flex-row lg:items-end lg:justify-between">
			<div>
				<div class=" flex items-center gap-3">
					<div class="bg-primary/10 text-primary rounded-lg p-3">
						<Icon icon="mdi:account-hard-hat-outline" class="text-2xl" />
					</div>
					<div>
						<h1 class="text-3xl font-black tracking-normal">移动生产报工工作台</h1>
						<p class="text-base-content/65 mt-1 text-sm">
							面向手机与 PDA 扫描流转卡报工，同时保留网页手动录入、良品与不良品登记、自动扣减 BOM 原材料库存。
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
		
		<!-- 1. Flow-card scan / web reporting entry -->
		<section class="card border-primary/20 bg-base-100 border shadow-md overflow-hidden relative">
			<div class="card-body p-4 sm:p-6 relative z-10 grid gap-5 lg:grid-cols-[1fr_minmax(320px,440px)] lg:items-center">
				<div class="flex items-start gap-4">
					<div class="bg-primary/10 text-primary rounded-xl p-3 shadow-sm">
						<Icon icon="mdi:cellphone-nfc" class="text-3xl" />
					</div>
					<div>
						<h3 class="text-lg font-black tracking-wide">流转卡扫码报工</h3>
						<p class="text-sm text-base-content/65 mt-1 leading-relaxed">
							员工使用手机或 PDA 打开网页，扫描流转卡上的二维码/条码后载入对应计划；无法扫码时，可直接输入计划号完成网页报工。
						</p>
						<div class="mt-3 flex flex-wrap gap-2 text-[11px] font-bold">
							<span class="badge badge-primary badge-outline gap-1"><Icon icon="mdi:qrcode-scan" />扫流转卡</span>
							<span class="badge badge-outline gap-1"><Icon icon="mdi:web" />网页报工</span>
							<span class="badge badge-outline gap-1"><Icon icon="mdi:gesture-tap-button" />触屏操作</span>
						</div>
					</div>
				</div>

				<form on:submit|preventDefault={handleFlowCardSubmit} class="w-full">
					<label class="label pb-1" for="flow-card-code-input">
						<span class="label-text text-xs font-bold">流转卡内容 / 计划号</span>
					</label>
					<div class="flex gap-2">
						<input
							id="flow-card-code-input"
							type="text"
							placeholder="扫描或输入 PLN-20260609-001"
							inputmode="text"
							autocomplete="off"
							class="input input-lg input-bordered min-w-0 flex-1 font-mono text-sm font-extrabold focus:outline-primary/50 focus:border-primary shadow-sm bg-base-100"
							bind:value={scanInput}
						/>
						<button 
							type="submit" 
							class="btn btn-primary btn-lg px-4"
							title="载入流转卡"
						>
							<Icon icon="mdi:arrow-right" class="text-xl" />
						</button>
					</div>
					<div class="mt-3 flex flex-wrap gap-2">
						<button
							type="button"
							class="btn btn-outline btn-sm gap-2"
							class:btn-active={isCameraScanning}
							disabled={isCameraStarting}
							on:click={isCameraScanning ? stopCameraScan : startCameraScan}
							title={isCameraScanning ? "关闭摄像头" : "调出摄像头扫码"}
						>
							<Icon icon={isCameraScanning ? "mdi:camera-off-outline" : "mdi:camera-outline"} class="text-base" />
							{isCameraScanning ? "关闭摄像头" : isCameraStarting ? "启动中..." : "摄像头扫码"}
						</button>
					</div>
					{#if isCameraScanning}
						<div class="mt-3 overflow-hidden rounded-lg border border-primary/30 bg-black shadow-inner">
							<video
								bind:this={videoEl}
								class="aspect-video w-full object-cover"
								playsinline
								muted
								aria-label="流转卡摄像头扫码预览"
							></video>
							<div class="bg-base-100/95 px-3 py-2 text-[11px] font-bold text-base-content/60">
								<div>将流转卡二维码/条码放入画面，识别成功后自动载入计划。</div>
								{#if scanEngine}
									<div class="mt-1 flex items-center gap-1 text-base-content/45">
										<Icon icon="mdi:radar" />
										{scanEngine}
									</div>
								{/if}
								{#if torchStatus}
									<div class="mt-1 flex items-center gap-1 {isTorchOn ? 'text-warning' : 'text-base-content/45'}">
										<Icon icon={isTorchOn ? "mdi:flashlight" : "mdi:flashlight-off"} />
										{torchStatus}
									</div>
								{/if}
							</div>
						</div>
					{:else if cameraError}
						<p class="mt-2 text-[11px] font-bold text-error">{cameraError}</p>
					{/if}
					<p class="mt-2 text-[11px] text-base-content/50">
						兼容二维码 URL、计划号文本和 PDA 扫码输入。
					</p>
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
							<!-- Mobile/PDA task cards -->
							<div class="grid gap-3 lg:hidden">
								{#each filteredTasks as plan}
									<article class="rounded-lg border border-base-300 bg-base-100 p-4 shadow-sm {plan.status === '已完成' ? 'opacity-60' : ''}">
										<div class="flex items-start justify-between gap-3">
											<div class="min-w-0">
												<div class="font-mono text-xs font-black text-primary">{plan.plan_code}</div>
												<h4 class="mt-1 truncate text-base font-black">{plan.material_name || '未知成品'}</h4>
												<div class="mt-0.5 font-mono text-[11px] text-base-content/50">{plan.material_code || '-'}</div>
											</div>
											<span class="badge badge-sm shrink-0 font-bold text-[10px] {
												plan.status === '已完成' ? 'badge-success' :
												plan.status === '已下发' ? 'badge-primary' :
												plan.status === '生产中' ? 'badge-info text-white' :
												'badge-warning'
											}">{plan.status}</span>
										</div>

										<div class="mt-3 grid grid-cols-2 gap-2 text-xs">
											<div class="rounded bg-base-200/50 p-2">
												<span class="block text-base-content/50">计划数量</span>
												<strong class="mt-0.5 block text-lg">{plan.plan_qty}</strong>
											</div>
											<div class="rounded bg-base-200/50 p-2">
												<span class="block text-base-content/50">已报合格</span>
												<strong class="mt-0.5 block text-lg text-success">{plan.reported_qty || 0}</strong>
											</div>
											<div class="rounded bg-base-200/50 p-2">
												<span class="block text-base-content/50">设备</span>
												<strong class="mt-0.5 block truncate">{plan.equipment_name || plan.equipment_code || '未排机台'}</strong>
											</div>
											<div class="rounded bg-base-200/50 p-2">
												<span class="block text-base-content/50">工装</span>
												<strong class="mt-0.5 block truncate">{plan.tooling_name || plan.tooling_code || '-'}</strong>
											</div>
										</div>

										{#if plan.status !== '已完成'}
											<button
												class="btn btn-primary mt-4 h-12 w-full font-bold"
												on:click={() => openReportingModal(plan)}
											>
												<Icon icon="mdi:clipboard-check-outline" class="text-lg" />
												网页报工
											</button>
										{:else}
											<div class="mt-4 flex h-12 items-center justify-center gap-1 rounded border border-success/30 bg-success/10 text-sm font-bold text-success">
												<Icon icon="mdi:check-circle" /> 已完工
											</div>
										{/if}
									</article>
								{/each}
								{#if filteredTasks.length === 0}
									<div class="rounded-lg border border-base-300 bg-base-100 py-12 text-center text-xs text-base-content/40">
										暂无待执行的机台日派工任务。
									</div>
								{/if}
							</div>

							<!-- Desktop task table -->
							<div class="hidden overflow-x-auto w-full lg:block">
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
												<td class="text-right text-xs">
													<span class="font-black">{plan.plan_qty}</span> 件
													{#if plan.reported_qty}
														<div class="text-[10px] text-success font-semibold mt-0.5">已报: {plan.reported_qty}</div>
													{/if}
												</td>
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
														plan.status === '生产中' ? 'badge-info text-white' :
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
															网页报工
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
											<th>质量状态</th>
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
													{#if log.defect_qty > 0 && log.defect_code}
														<button
															type="button"
															class="badge badge-sm font-bold text-[10px] border cursor-pointer hover:border-primary transition gap-1 {
																log.defect_status === '待处理' ? 'bg-warning/20 border-warning text-warning-content' :
																log.defect_status === '已返工' ? 'bg-info/20 border-info text-info-content' :
																log.defect_status === '已报废' ? 'bg-error/20 border-error text-error-content' :
																'bg-success/20 border-success text-success-content'
															}"
															on:click={() => openDefectDetailModal(log)}
														>
															<Icon icon="mdi:alert-circle-outline" />
															{log.defect_code} ({log.defect_status})
														</button>
													{:else if log.defect_qty > 0}
														<span class="text-xs text-error font-semibold flex items-center gap-0.5">
															<Icon icon="mdi:clock-outline" />
															待同步
														</span>
													{:else}
														<span class="text-xs text-base-content/30">-</span>
													{/if}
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
												<td colspan="10" class="text-center py-12 text-xs text-base-content/40">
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
							移动报工指引
						</h4>
						<ul class="text-xs space-y-3 text-base-content/70 leading-relaxed list-decimal pl-4">
							<li>手机或 PDA 打开本报工网页，使用设备自带扫码能力读取<strong>流转卡二维码/条码</strong>。</li>
							<li>流转卡可写入计划号，也可写入带 <strong>plan_code</strong> 参数的网页链接。</li>
							<li>扫码失败时，在顶部输入框手动录入计划号，同样可以载入任务。</li>
							<li>现场人员确认任务后录入良品、不良品和报工人，点击提交完成网页报工。</li>
							<li>提交成功后，系统自动扣减 BOM 原材料、登记完工入库，并同步不良记录。</li>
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
			<div class="modal-box max-w-lg border border-base-300 p-4 sm:p-6">
				<!-- Modal Title -->
				<h3 class="font-black text-lg flex items-center gap-2 border-b pb-3 text-base-content">
					<Icon icon="mdi:cellphone-check" class="text-primary text-xl" />
					流转卡网页报工 - {modalPlan.plan_code}
				</h3>

				<!-- Form body -->
				<form on:submit|preventDefault={submitCompletionReport} class="py-4 space-y-4">
					
					<!-- Task basic metadata card -->
					<div class="grid grid-cols-1 gap-3 bg-base-200/50 p-3 rounded border border-base-200 text-xs sm:grid-cols-2">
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
						<div class="flex-1">
							<span>排产总量: <strong>{modalPlan.plan_qty}</strong> 件 | 已报合格: <strong>{modalPlan.reported_qty || 0}</strong> 件 | 已报不良: <strong>{modalPlan.defect_qty || 0}</strong> 件</span>
							<span class="block mt-0.5 opacity-80">本次待报完工数: <strong>{Math.max(0, modalPlan.plan_qty - (modalPlan.reported_qty || 0))}</strong> 件。</span>
						</div>
					</div>

					<!-- Input block -->
					<div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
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

					<div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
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
								提交网页报工
							{/if}
						</button>
					</div>
				</form>
			</div>
		</div>
	{/if}
	<!-- Defect Detail Modal -->
	{#if showDefectDetailModal && selectedDefectLog}
		<div class="modal modal-open z-50 bg-black/40">
			<div class="modal-box max-w-md border border-base-300">
				<h3 class="font-black text-lg flex items-center gap-2 border-b pb-3 text-base-content">
					<Icon icon="mdi:alert-circle" class="text-warning text-xl" />
					不良品登记详情
				</h3>
				<div class="py-4 space-y-4 text-xs">
					<div class="grid grid-cols-2 gap-3">
						<div class="bg-base-200/50 p-2.5 rounded border border-base-200">
							<span class="opacity-50 block">不良单号</span>
							<strong class="text-sm font-mono font-bold text-primary block mt-0.5">{selectedDefectLog.defect_code || '待生成'}</strong>
						</div>
						<div class="bg-base-200/50 p-2.5 rounded border border-base-200">
							<span class="opacity-50 block">处置状态</span>
							<span class="badge badge-sm font-bold mt-1 {
								selectedDefectLog.defect_status === '待处理' ? 'badge-warning' :
								selectedDefectLog.defect_status === '已返工' ? 'badge-info text-white' :
								selectedDefectLog.defect_status === '已报废' ? 'badge-error' :
								'badge-success'
							}">{selectedDefectLog.defect_status || '待处理'}</span>
						</div>
					</div>

					<div class="space-y-2.5 bg-base-200/30 p-3 rounded border border-base-200/50">
						<div>
							<span class="opacity-50 block">物料成品</span>
							<strong class="text-base-content block mt-0.5">{selectedDefectLog.material_name}</strong>
							<span class="font-mono opacity-50 block mt-0.5">{selectedDefectLog.material_code}</span>
						</div>
						<div class="grid grid-cols-2 gap-2 border-t pt-2 border-base-200">
							<div>
								<span class="opacity-50 block">不良数量</span>
								<strong class="text-error font-bold mt-0.5 block">{selectedDefectLog.defect_qty} 件</strong>
							</div>
							<div>
								<span class="opacity-50 block">报工合格数</span>
								<strong class="text-success font-bold mt-0.5 block">{selectedDefectLog.reported_qty} 件</strong>
							</div>
						</div>
						<div class="grid grid-cols-2 gap-2 border-t pt-2 border-base-200">
							<div>
								<span class="opacity-50 block">报工人员</span>
								<span class="font-semibold block mt-0.5">{selectedDefectLog.operator}</span>
							</div>
							<div>
								<span class="opacity-50 block">登记时间</span>
								<span class="block mt-0.5 opacity-80">{selectedDefectLog.created_at}</span>
							</div>
						</div>
						<div class="border-t pt-2 border-base-200">
							<span class="opacity-50 block">不良原因 / 备注</span>
							<p class="mt-0.5 text-base-content/80 font-medium whitespace-pre-wrap">{selectedDefectLog.remark || '无'}</p>
						</div>
					</div>
				</div>
				<div class="modal-action border-t pt-3 flex justify-between items-center">
					<div>
						{#if selectedDefectLog.defect_status === '待处理'}
							<a 
								href="/defect-tracking?search={selectedDefectLog.defect_code}" 
								class="btn btn-sm btn-primary font-bold shadow-sm"
								on:click={closeDefectDetailModal}
							>
								<Icon icon="mdi:progress-wrench" class="mr-0.5" />
								去处理该缺陷
							</a>
						{:else}
							<a 
								href="/defect-tracking" 
								class="btn btn-sm btn-outline btn-ghost font-bold text-xs"
								on:click={closeDefectDetailModal}
							>
								<Icon icon="mdi:open-in-new" class="mr-0.5" />
								查看所有质量记录
							</a>
						{/if}
					</div>
					<button class="btn btn-outline btn-sm" type="button" on:click={closeDefectDetailModal}>
						关闭
					</button>
				</div>
			</div>
		</div>
	{/if}
</div>
