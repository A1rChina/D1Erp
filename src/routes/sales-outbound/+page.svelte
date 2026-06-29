<script lang="ts">
	import Icon from "@iconify/svelte";
	import { onMount } from "svelte";

	type Container = {
		id: number;
		container_code: string;
		container_name: string;
		container_type: string;
		max_weight: number;
		dimensions: string;
		remark: string;
	};

	type ContainerStandard = {
		id: number;
		material_code: string;
		material_name: string;
		container_code: string;
		standard_qty: number;
		remark: string;
	};

	type VehicleDispatch = {
		id: number;
		dispatch_code: string;
		license_plate: string;
		driver_name: string;
		driver_phone: string;
		carrier: string;
		load_weight: number;
		shipping_date: string;
		status: string; // 待发车, 在途, 已签收, 已取消
		remark: string;
	};

	type OutboundOrder = {
		id: number;
		outbound_code: string;
		dispatch_code: string | null;
		delivery_code: string;
		customer_name: string;
		project_name: string;
		material_code: string;
		material_name: string;
		qty: number;
		container_code: string;
		container_qty: number;
		status: string; // 待发货, 已发货, 运输中, 已签收
		print_status: string; // 未打印, 已打印
		outbound_date: string | null;
		operator: string;
		remark: string;
		container_name?: string;
		container_type?: string;
	};

	type DeliveryRequirement = {
		id: number;
		delivery_code: string;
		forecast_code: string;
		delivery_date: string;
		delivery_qty: number;
		status: string; // 待排产, 排产中, 已交付
		remark: string;
		material_name: string;
		material_code: string;
		project_name: string;
		customer_name: string;
	};

	const dateStr = () => new Date().toISOString().slice(0, 10);

	// State lists
	let containers: Container[] = [];
	let standards: ContainerStandard[] = [];
	let vehicles: VehicleDispatch[] = [];
	let outbounds: OutboundOrder[] = [];
	let deliveries: DeliveryRequirement[] = [];

	// UI State
	let activeTab = "outbound"; // outbound | vehicles | containers
	let isLoading = true;
	let message = "";
	let messageType = "info"; // info | success | error

	// Search & Filters
	let deliverySearch = "";
	let outboundSearch = "";
	let outboundStatusFilter = "全部";
	let vehicleSearch = "";

	// Modal States
	let isOutboundModalOpen = false;
	let selectedDelivery: DeliveryRequirement | null = null;
	let selectedContainerCode = "";
	let computedContainerQty = 0;
	let outboundOperator = "admin";
	let outboundRemark = "";

	// Print Invoice Modal
	let isPrintModalOpen = false;
	let printOrder: OutboundOrder | null = null;

	// Assign Vehicle Modal
	let isAssignModalOpen = false;
	let assignOrder: OutboundOrder | null = null;
	let selectedDispatchCode = "";

	// Container CRUD Modal
	let isContainerModalOpen = false;
	let editingContainer: Partial<Container> | null = null;

	// Standard CRUD Modal
	let isStandardModalOpen = false;
	let editingStandard: Partial<ContainerStandard> | null = null;

	// Vehicle CRUD Modal
	let isVehicleModalOpen = false;
	let editingVehicle: Partial<VehicleDispatch> | null = null;

	// Selected vehicle for details view
	let selectedVehicleCode = "";

	// Toast message helper
	function showToast(msg: string, type = "info") {
		message = msg;
		messageType = type;
		setTimeout(() => {
			if (message === msg) message = "";
		}, 4000);
	}

	// Fetch Data
	async function loadAllData() {
		isLoading = true;
		try {
			// Fetch outbound data
			const res = await fetch("/api/sales-outbound");
			if (res.ok) {
				const data = (await res.json()) as any;
				if (data.success) {
					containers = data.containers || [];
					standards = data.standards || [];
					vehicles = data.vehicles || [];
					outbounds = data.outbounds || [];
				}
			}

			// Fetch delivery requirements
			const delRes = await fetch("/api/delivery-requirements");
			if (delRes.ok) {
				const delData = (await delRes.json()) as any;
				if (delData.success) {
					deliveries = delData.data || [];
				}
			}
		} catch (err: any) {
			showToast("获取数据失败: " + err.message, "error");
		} finally {
			isLoading = false;
		}
	}

	onMount(() => {
		loadAllData();
	});

	// --- Packing Standard Calculation ---
	$: matchingStandard = (selectedDelivery && selectedContainerCode) 
		? standards.find(s => s.material_code === selectedDelivery!.material_code && s.container_code === selectedContainerCode)
		: null;

	$: {
		if (selectedDelivery && selectedContainerCode) {
			const std = matchingStandard;
			if (std && std.standard_qty > 0) {
				computedContainerQty = Math.ceil(selectedDelivery.delivery_qty / std.standard_qty);
			} else {
				// Default fallback
				computedContainerQty = Math.ceil(selectedDelivery.delivery_qty / 10);
			}
		}
	}

	// --- Actions ---

	// Open Outbound Down-Push Modal
	function openOutboundModal(del: DeliveryRequirement) {
		selectedDelivery = del;
		// Auto select standard container for this product if defined
		const matchedStd = standards.find(s => s.material_code === del.material_code);
		selectedContainerCode = matchedStd ? matchedStd.container_code : (containers[0]?.container_code || "");
		outboundRemark = "";
		isOutboundModalOpen = true;
	}

	// Submit Down-Push Outbound Order
	async function submitOutbound() {
		if (!selectedDelivery || !selectedContainerCode || computedContainerQty <= 0) return;
		try {
			const res = await fetch("/api/sales-outbound", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					action: "create_outbound",
					delivery_code: selectedDelivery.delivery_code,
					customer_name: selectedDelivery.customer_name,
					project_name: selectedDelivery.project_name,
					material_code: selectedDelivery.material_code,
					material_name: selectedDelivery.material_name,
					qty: selectedDelivery.delivery_qty,
					container_code: selectedContainerCode,
					container_qty: computedContainerQty,
					operator: outboundOperator,
					remark: outboundRemark
				})
			});

			if (res.ok) {
				const json = (await res.json()) as any;
				if (json.success) {
					showToast(`出库单 ${json.data?.outbound_code || ""} 生成成功！`, "success");
					isOutboundModalOpen = false;
					await loadAllData();
				} else {
					showToast(json.error || "生成出库单失败", "error");
				}
			}
		} catch (err: any) {
			showToast("请求错误: " + err.message, "error");
		}
	}

	// Open Assign Vehicle Modal
	function openAssignModal(order: OutboundOrder) {
		assignOrder = order;
		selectedDispatchCode = order.dispatch_code || (vehicles.find(v => v.status === "待发车")?.dispatch_code || "");
		isAssignModalOpen = true;
	}

	// Submit Vehicle Assignment
	async function submitAssign() {
		if (!assignOrder) return;
		try {
			const res = await fetch("/api/sales-outbound", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					action: "assign_vehicle",
					outbound_codes: [assignOrder.outbound_code],
					dispatch_code: selectedDispatchCode || null,
					operator: "admin"
				})
			});

			if (res.ok) {
				const json = (await res.json()) as any;
				if (json.success) {
					showToast("车辆分派成功！库存已同步自动扣减。", "success");
					isAssignModalOpen = false;
					await loadAllData();
				} else {
					showToast(json.error || "车辆分派失败", "error");
				}
			}
		} catch (err: any) {
			showToast("请求错误: " + err.message, "error");
		}
	}

	// Print invoice handler
	function openPrintModal(order: OutboundOrder) {
		printOrder = order;
		isPrintModalOpen = true;
	}

	async function printInvoice() {
		if (!printOrder) return;
		
		// Call API to mark as printed
		try {
			await fetch("/api/sales-outbound", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					action: "print_outbound",
					outbound_code: printOrder.outbound_code
				})
			});
		} catch (err) {
			console.error("Failed to update print status", err);
		}

		// Trigger native print dialog
		setTimeout(() => {
			window.print();
			loadAllData(); // reload to show updated print status
		}, 100);
	}

	// Manually update outbound order status
	async function updateOutboundStatus(order: OutboundOrder, status: string) {
		try {
			const res = await fetch("/api/sales-outbound", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					action: "update_outbound_status",
					outbound_code: order.outbound_code,
					status,
					operator: "admin"
				})
			});

			if (res.ok) {
				const json = (await res.json()) as any;
				if (json.success) {
					showToast(`出库单 ${order.outbound_code} 状态已更新为 [${status}]`, "success");
					await loadAllData();
				}
			}
		} catch (err: any) {
			showToast("更新状态出错: " + err.message, "error");
		}
	}

	// Update Dispatch Vehicle Status (Transit / Arrived / Cancelled)
	async function updateVehicleStatus(vd: VehicleDispatch, status: string) {
		try {
			const res = await fetch("/api/sales-outbound", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					action: "update_vehicle_status",
					dispatch_code: vd.dispatch_code,
					status,
					operator: "admin"
				})
			});

			if (res.ok) {
				const json = (await res.json()) as any;
				if (json.success) {
					showToast(`派车单 ${vd.dispatch_code} 状态已变更为 [${status}]，相关出库单已同步更新。`, "success");
					await loadAllData();
				}
			}
		} catch (err: any) {
			showToast("更新车辆状态失败: " + err.message, "error");
		}
	}

	// --- Vehicle CRUD ---
	function openVehicleModal(vd?: VehicleDispatch) {
		if (vd) {
			editingVehicle = { ...vd };
		} else {
			editingVehicle = {
				license_plate: "",
				driver_name: "",
				driver_phone: "",
				carrier: "",
				load_weight: 5.0,
				shipping_date: dateStr(),
				status: "待发车",
				remark: ""
			};
		}
		isVehicleModalOpen = true;
	}

	async function saveVehicle() {
		if (!editingVehicle || !editingVehicle.license_plate || !editingVehicle.driver_name || !editingVehicle.shipping_date) {
			showToast("请填写车牌号、司机姓名和发货日期", "error");
			return;
		}

		try {
			const res = await fetch("/api/sales-outbound", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					action: "save_vehicle",
					...editingVehicle
				})
			});

			if (res.ok) {
				const json = (await res.json()) as any;
				if (json.success) {
					showToast("车辆运单保存成功！", "success");
					isVehicleModalOpen = false;
					await loadAllData();
				} else {
					showToast(json.error || "保存失败", "error");
				}
			}
		} catch (err: any) {
			showToast("请求出错: " + err.message, "error");
		}
	}

	async function deleteVehicle(vd: VehicleDispatch) {
		if (!confirm(`您确定要删除派车任务「${vd.dispatch_code}」吗？`)) return;
		try {
			const res = await fetch("/api/sales-outbound", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					action: "delete_vehicle",
					dispatch_code: vd.dispatch_code
				})
			});
			if (res.ok) {
				const json = (await res.json()) as any;
				if (json.success) {
					showToast("车辆运单已成功删除", "success");
					await loadAllData();
				}
			}
		} catch (err: any) {
			showToast("删除车辆运单失败: " + err.message, "error");
		}
	}

	// --- Container CRUD ---
	function openContainerModal(c?: Container) {
		if (c) {
			editingContainer = { ...c };
		} else {
			editingContainer = {
				container_code: "",
				container_name: "",
				container_type: "托盘",
				max_weight: 100,
				dimensions: "",
				remark: ""
			};
		}
		isContainerModalOpen = true;
	}

	async function saveContainer() {
		if (!editingContainer || !editingContainer.container_code || !editingContainer.container_name) {
			showToast("请填写盛具编码和名称", "error");
			return;
		}

		try {
			const res = await fetch("/api/sales-outbound", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					action: "save_container",
					...editingContainer
				})
			});

			if (res.ok) {
				const json = (await res.json()) as any;
				if (json.success) {
					showToast("盛具档案保存成功！", "success");
					isContainerModalOpen = false;
					await loadAllData();
				} else {
					showToast(json.error || "保存失败", "error");
				}
			}
		} catch (err: any) {
			showToast("请求出错: " + err.message, "error");
		}
	}

	async function deleteContainer(c: Container) {
		if (!confirm(`您确认删除盛具档案「${c.container_name} (${c.container_code})」吗？这可能会影响引用它的标准和出库单。`)) return;
		try {
			const res = await fetch("/api/sales-outbound", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					action: "delete_container",
					container_code: c.container_code
				})
			});
			if (res.ok) {
				const json = (await res.json()) as any;
				if (json.success) {
					showToast("盛具已成功删除", "success");
					await loadAllData();
				}
			}
		} catch (err: any) {
			showToast("删除盛具失败: " + err.message, "error");
		}
	}

	// --- Packing Standard CRUD ---
	function openStandardModal(s?: ContainerStandard) {
		if (s) {
			editingStandard = { ...s };
		} else {
			editingStandard = {
				material_code: "PRD-CAB-001",
				material_name: "高配控制柜",
				container_code: containers[0]?.container_code || "",
				standard_qty: 10,
				remark: ""
			};
		}
		isStandardModalOpen = true;
	}

	async function saveStandard() {
		if (!editingStandard || !editingStandard.material_code || !editingStandard.container_code || !editingStandard.standard_qty) {
			showToast("请填写物料编码、盛具编码和装箱数", "error");
			return;
		}

		// Sync material name based on code
		if (editingStandard.material_code === "PRD-CAB-001") {
			editingStandard.material_name = "高配控制柜";
		} else if (editingStandard.material_code === "PRD-BOX-002") {
			editingStandard.material_name = "标准配电箱";
		}

		try {
			const res = await fetch("/api/sales-outbound", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					action: "save_standard",
					...editingStandard
				})
			});

			if (res.ok) {
				const json = (await res.json()) as any;
				if (json.success) {
					showToast("包装装箱标准保存成功！", "success");
					isStandardModalOpen = false;
					await loadAllData();
				} else {
					showToast(json.error || "保存失败", "error");
				}
			}
		} catch (err: any) {
			showToast("请求出错: " + err.message, "error");
		}
	}

	async function deleteStandard(s: ContainerStandard) {
		if (!confirm("您确定要删除该包装标准吗？")) return;
		try {
			const res = await fetch("/api/sales-outbound", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					action: "delete_standard",
					id: s.id
				})
			});
			if (res.ok) {
				const json = (await res.json()) as any;
				if (json.success) {
					showToast("包装标准已成功删除", "success");
					await loadAllData();
				}
			}
		} catch (err: any) {
			showToast("删除标准失败: " + err.message, "error");
		}
	}

	// --- Reactive derived filtering ---
	$: filteredDeliveries = deliveries.filter(d => {
		if (d.status === "已交付") return false;
		const searchNorm = deliverySearch.trim().toLowerCase();
		return !searchNorm ||
			d.delivery_code.toLowerCase().includes(searchNorm) ||
			d.material_name.toLowerCase().includes(searchNorm) ||
			d.material_code.toLowerCase().includes(searchNorm) ||
			d.project_name.toLowerCase().includes(searchNorm) ||
			d.customer_name.toLowerCase().includes(searchNorm);
	});

	$: filteredOutbounds = outbounds.filter(o => {
		const statusMatch = outboundStatusFilter === "全部" || o.status === outboundStatusFilter;
		const searchNorm = outboundSearch.trim().toLowerCase();
		const matchesSearch = !searchNorm ||
			o.outbound_code.toLowerCase().includes(searchNorm) ||
			(o.dispatch_code && o.dispatch_code.toLowerCase().includes(searchNorm)) ||
			o.delivery_code.toLowerCase().includes(searchNorm) ||
			o.material_name.toLowerCase().includes(searchNorm) ||
			o.material_code.toLowerCase().includes(searchNorm) ||
			o.customer_name.toLowerCase().includes(searchNorm) ||
			o.project_name.toLowerCase().includes(searchNorm);
		return statusMatch && matchesSearch;
	});

	$: filteredVehicles = vehicles.filter(v => {
		const searchNorm = vehicleSearch.trim().toLowerCase();
		return !searchNorm ||
			v.dispatch_code.toLowerCase().includes(searchNorm) ||
			v.license_plate.toLowerCase().includes(searchNorm) ||
			v.driver_name.toLowerCase().includes(searchNorm) ||
			v.carrier.toLowerCase().includes(searchNorm);
	});

	// Get outbound orders associated with the selected vehicle
	$: vehicleOrders = selectedVehicleCode 
		? outbounds.filter(o => o.dispatch_code === selectedVehicleCode)
		: [];

	$: totalVehiclePackages = vehicleOrders.reduce((sum, o) => sum + o.container_qty, 0);
	$: totalVehicleItems = vehicleOrders.reduce((sum, o) => sum + o.qty, 0);

	// Select first vehicle by default when viewing transport tab
	$: {
		if (activeTab === "vehicles" && !selectedVehicleCode && vehicles.length > 0) {
			selectedVehicleCode = vehicles[0].dispatch_code;
		}
	}

	// KPI computed metrics
	$: kpiPendingCount = outbounds.filter(o => o.status === "待发货").length;
	$: kpiTransitCount = outbounds.filter(o => o.status === "运输中" || o.status === "已发货").length;
	$: kpiSignedCount = outbounds.filter(o => o.status === "已签收").length;
	$: kpiTodayDispatches = vehicles.filter(v => v.shipping_date === dateStr() && v.status !== "已取消").length;

</script>

<svelte:head>
	<title>销售出库与运输安排 | D1 Manager</title>
</svelte:head>

<!-- Print invoice layout ONLY (visible when printing) -->
<div class="print-only hidden print:block bg-white text-black p-8 text-sm font-sans w-full max-w-[800px] mx-auto">
	{#if printOrder}
		{@const vehicleInfo = vehicles.find(v => v.dispatch_code === printOrder!.dispatch_code)}
		<div class="border-2 border-black p-6 space-y-6">
			<!-- Header -->
			<div class="flex justify-between items-start border-b-2 border-black pb-4">
				<div>
					<h1 class="text-2xl font-bold tracking-wider">销售出库发货单</h1>
					<p class="text-xs text-gray-500 mt-1">SALES OUTBOUND DELIVERY NOTE</p>
				</div>
				<div class="text-right">
					<div class="font-mono text-base font-bold">发货单号: {printOrder.outbound_code}</div>
					<div class="text-xs text-gray-500 mt-1">发货日期: {printOrder.outbound_date || dateStr()}</div>
				</div>
			</div>

			<!-- Customer and logistics info -->
			<div class="grid grid-cols-2 gap-4 text-xs">
				<div class="space-y-1">
					<div><strong>客户名称：</strong>{printOrder.customer_name}</div>
					<div><strong>项目名称：</strong>{printOrder.project_name}</div>
					<div><strong>收货地址：</strong>华东/华南客户交货指定地点</div>
					<div><strong>关联交期计划：</strong>{printOrder.delivery_code}</div>
				</div>
				<div class="space-y-1">
					<div><strong>承运商：</strong>{vehicleInfo?.carrier || "自主运输/商定"}</div>
					<div><strong>运输车辆：</strong>{vehicleInfo?.license_plate || "未指定"}</div>
					<div><strong>司机姓名：</strong>{vehicleInfo?.driver_name || "未指定"}</div>
					<div><strong>联系电话：</strong>{vehicleInfo?.driver_phone || "未指定"}</div>
				</div>
			</div>

			<!-- Material Details Table -->
			<table class="table table-bordered w-full text-xs text-black border border-black">
				<thead>
					<tr class="border-b border-black bg-gray-100 font-bold">
						<th class="border border-black py-2 pl-2">序号</th>
						<th class="border border-black py-2">成品编码</th>
						<th class="border border-black py-2">品名规格</th>
						<th class="border border-black py-2 text-right">发货数量 (件)</th>
						<th class="border border-black py-2">包装盛具</th>
						<th class="border border-black py-2 text-right">盛具数量</th>
						<th class="border border-black py-2">备注</th>
					</tr>
				</thead>
				<tbody>
					<tr class="border-b border-black">
						<td class="border border-black py-2 pl-2">1</td>
						<td class="border border-black py-2 font-mono">{printOrder.material_code}</td>
						<td class="border border-black py-2 font-bold">{printOrder.material_name}</td>
						<td class="border border-black py-2 text-right font-bold">{printOrder.qty}</td>
						<td class="border border-black py-2">{printOrder.container_name || "托盘"}</td>
						<td class="border border-black py-2 text-right font-bold">{printOrder.container_qty} 箱/托</td>
						<td class="border border-black py-2">{printOrder.remark || "-"}</td>
					</tr>
				</tbody>
			</table>

			<!-- Standard instructions -->
			<div class="text-[10px] text-gray-500 space-y-1 mt-4">
				<p>1. 本单据为发货及签收凭证，请承运商妥善保管并及时收回客户盖章回单。</p>
				<p>2. 收货方应在接收货物时当场核对物料编码、规格及数量，无误后签字确认。</p>
			</div>

			<!-- Barcode placeholder -->
			<div class="flex justify-between items-end pt-8">
				<div class="flex gap-12 text-xs">
					<div class="space-y-4">
						<div>发货人 (签字)：_________________</div>
						<div class="text-[10px] text-gray-400">日期：____年__月__日</div>
					</div>
					<div class="space-y-4">
						<div>承运人 (司机签名)：_____________</div>
						<div class="text-[10px] text-gray-400">日期：____年__月__日</div>
					</div>
					<div class="space-y-4">
						<div>收货方确认 (签字/盖章)：_________</div>
						<div class="text-[10px] text-gray-400">日期：____年__月__日</div>
					</div>
				</div>
				<div class="flex flex-col items-center">
					<div class="border border-black p-2 font-mono text-[9px] flex flex-col items-center bg-white">
						<!-- Visual mock barcode -->
						<div class="flex gap-0.5 h-8 w-32 bg-black items-stretch">
							<div class="w-1 bg-white"></div>
							<div class="w-2"></div>
							<div class="w-1 bg-white"></div>
							<div class="w-0.5"></div>
							<div class="w-1.5"></div>
							<div class="w-1 bg-white"></div>
							<div class="w-2"></div>
							<div class="w-1"></div>
							<div class="w-0.5"></div>
							<div class="w-1.5"></div>
							<div class="w-2 bg-white"></div>
						</div>
						<span class="mt-1">{printOrder.outbound_code}</span>
					</div>
				</div>
			</div>
		</div>
	{/if}
</div>

<!-- Screen Layout -->
<div class="min-h-full bg-base-200/50 print:hidden">
	<!-- Top Banner -->
	<section class="border-base-300 bg-base-100 border-b">
		<div class="mx-auto flex max-w-[1600px] flex-col gap-4 px-6 py-5 lg:flex-row lg:items-end lg:justify-between">
			<div>
				<div class=" flex items-center gap-3">
					<div class="bg-primary/10 text-primary rounded-lg p-3">
						<Icon icon="mdi:package-variant-closed" class="text-2xl" />
					</div>
					<div>
						<h1 class="text-3xl font-black tracking-normal">销售出库发货管理</h1>
						<p class="text-base-content/65 mt-1 text-sm">承接交付计划下推发货，根据包装标准折算盛具箱数，安排物流车辆并套打发货单。</p>
					</div>
				</div>
			</div>

			<!-- Tabs Switcher -->
			<div class="tabs tabs-box bg-base-200 p-1 rounded-xl flex gap-1 self-start">
				<button 
					type="button" 
					class="btn btn-sm btn-ghost rounded-lg font-bold gap-1.5 transition-all {activeTab === 'outbound' ? 'bg-base-100 text-primary shadow-sm hover:bg-base-100' : 'text-base-content/70'}"
					on:click={() => activeTab = "outbound"}
				>
					<Icon icon="mdi:package-variant-closed" class="text-base" />
					出库发货管理
				</button>
				<button 
					type="button" 
					class="btn btn-sm btn-ghost rounded-lg font-bold gap-1.5 transition-all {activeTab === 'vehicles' ? 'bg-base-100 text-primary shadow-sm hover:bg-base-100' : 'text-base-content/70'}"
					on:click={() => activeTab = "vehicles"}
				>
					<Icon icon="mdi:truck-delivery-outline" class="text-base" />
					车辆与运输计划
				</button>
				<button 
					type="button" 
					class="btn btn-sm btn-ghost rounded-lg font-bold gap-1.5 transition-all {activeTab === 'containers' ? 'bg-base-100 text-primary shadow-sm hover:bg-base-100' : 'text-base-content/70'}"
					on:click={() => activeTab = "containers"}
				>
					<Icon icon="mdi:card-account-details-outline" class="text-base" />
					盛具与包装参数
				</button>
			</div>
		</div>
	</section>

	<main class="mx-auto max-w-[1600px] space-y-6 px-6 py-6">

		<!-- Toast Notifications -->
		{#if message}
			<div class="alert shadow-md border-base-300 flex items-center justify-between py-3 text-sm transition-all {
				messageType === 'success' ? 'alert-success text-success-content' : 
				messageType === 'error' ? 'alert-error text-error-content' : 'alert-info text-info-content'
			}">
				<div class="flex items-center gap-2">
					<Icon icon={
						messageType === 'success' ? 'mdi:check-circle-outline' : 
						messageType === 'error' ? 'mdi:close-circle-outline' : 'mdi:information-outline'
					} class="text-lg" />
					<span>{message}</span>
				</div>
				<button class="btn btn-ghost btn-xs btn-square" on:click={() => message = ""}>
					<Icon icon="mdi:close" />
				</button>
			</div>
		{/if}

		<!-- KPI Indicators (Visible on Outbound & Vehicle tab) -->
		{#if activeTab !== "containers"}
			<div class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
				<div class="card bg-base-100 border border-base-300 shadow-sm p-4">
					<div class="flex items-center justify-between text-base-content/60 text-xs font-semibold">
						<span>待发货出库单</span>
						<Icon icon="mdi:calendar-clock" class="text-lg text-amber-500" />
					</div>
					<div class="mt-2 text-3xl font-black text-amber-500">{kpiPendingCount} <span class="text-xs font-normal">单</span></div>
					<p class="text-[10px] text-base-content/50 mt-1">交付计划已下推，等待分派车辆发货</p>
				</div>
				<div class="card bg-base-100 border border-base-300 shadow-sm p-4">
					<div class="flex items-center justify-between text-base-content/60 text-xs font-semibold">
						<span>在途发运中</span>
						<Icon icon="mdi:truck-outline" class="text-lg text-primary" />
					</div>
					<div class="mt-2 text-3xl font-black text-primary">{kpiTransitCount} <span class="text-xs font-normal">单</span></div>
					<p class="text-[10px] text-base-content/50 mt-1">车辆已起运，等待客户签收回单反馈</p>
				</div>
				<div class="card bg-base-100 border border-base-300 shadow-sm p-4">
					<div class="flex items-center justify-between text-base-content/60 text-xs font-semibold">
						<span>已到达签收</span>
						<Icon icon="mdi:check-circle-outline" class="text-lg text-success" />
					</div>
					<div class="mt-2 text-3xl font-black text-success">{kpiSignedCount} <span class="text-xs font-normal">单</span></div>
					<p class="text-[10px] text-base-content/50 mt-1">发货流程闭环，回单已被登记确认</p>
				</div>
				<div class="card bg-base-100 border border-base-300 shadow-sm p-4">
					<div class="flex items-center justify-between text-base-content/60 text-xs font-semibold">
						<span>今日计划运次</span>
						<Icon icon="mdi:truck-delivery-outline" class="text-lg text-secondary" />
					</div>
					<div class="mt-2 text-3xl font-black text-secondary">{kpiTodayDispatches} <span class="text-xs font-normal">车</span></div>
					<p class="text-[10px] text-base-content/50 mt-1">今日安排发货的物流大车与自提频次</p>
				</div>
			</div>
		{/if}

		<!-- MAIN TAB CONTENT -->
		{#if isLoading}
			<div class="flex h-96 flex-col items-center justify-center gap-2">
				<span class="loading loading-spinner loading-lg text-primary"></span>
				<span class="text-base-content/60 text-sm font-semibold">加载数据中...</span>
			</div>
		{:else if activeTab === "outbound"}
			<!-- TAB 1: OUTBOUND & DELIVERY -->
			<div class="grid grid-cols-1 xl:grid-cols-[4.5fr_5.5fr] gap-6 items-start">
				
				<!-- Left panel: Pending Deliveries -->
				<section class="card border border-base-300 bg-base-100 shadow-sm overflow-hidden">
					<div class="bg-base-200/40 px-5 py-4 border-b border-base-300 flex flex-wrap items-center justify-between gap-2">
						<div>
							<h2 class="text-base font-bold flex items-center gap-1.5">
								<Icon icon="mdi:calendar-clock" class="text-primary text-lg" />
								待出库发货交付计划
							</h2>
							<p class="text-xs text-base-content/50 mt-0.5">客户提送货日历中的滚动待发成品清单</p>
						</div>
						<div class="w-full sm:w-48">
							<input class="input input-sm input-bordered w-full" type="search" placeholder="搜索成品、计划、项目..." bind:value={deliverySearch} />
						</div>
					</div>

					<div class="overflow-x-auto min-h-[300px]">
						{#if filteredDeliveries.length === 0}
							<div class="text-center py-20 text-sm text-base-content/40">暂无待发货的交付计划</div>
						{:else}
							<table class="table table-sm table-zebra w-full text-xs">
								<thead>
									<tr class="bg-base-200/25">
										<th class="py-2.5 pl-4">计划交期</th>
										<th>计划号</th>
										<th>项目/客户</th>
										<th>成品名称</th>
										<th class="text-right">计划数</th>
										<th>操作</th>
									</tr>
								</thead>
								<tbody>
									{#each filteredDeliveries as del}
										<tr class="hover">
											<td class="font-mono font-bold pl-4 py-3">{del.delivery_date}</td>
											<td class="font-mono text-primary">{del.delivery_code}</td>
											<td>
												<span class="font-semibold block">{del.project_name}</span>
												<span class="text-[10px] text-base-content/50 block mt-0.5">{del.customer_name}</span>
											</td>
											<td>
												<span class="font-semibold block">{del.material_name}</span>
												<span class="font-mono text-[10px] text-base-content/50 block mt-0.5">{del.material_code}</span>
											</td>
											<td class="text-right font-black text-sm pr-4">{del.delivery_qty}</td>
											<td>
												<button class="btn btn-xs btn-primary gap-1" on:click={() => openOutboundModal(del)}>
													<Icon icon="mdi:arrow-right-bold" class="text-xs" />
													下推发货
												</button>
											</td>
										</tr>
									{/each}
								</tbody>
							</table>
						{/if}
					</div>
				</section>

				<!-- Right panel: Outbound Order Ledger -->
				<section class="card border border-base-300 bg-base-100 shadow-sm overflow-hidden">
					<div class="bg-base-200/40 px-5 py-4 border-b border-base-300 space-y-3">
						<div class="flex flex-wrap items-center justify-between gap-2">
							<div>
								<h2 class="text-base font-bold flex items-center gap-1.5">
									<Icon icon="mdi:package-variant-closed" class="text-primary text-lg" />
									销售出库单/发货单台账
								</h2>
								<p class="text-xs text-base-content/50 mt-0.5">管理已下推的出库单、分配派车任务及打印发货单</p>
							</div>
							<div class="flex gap-2 w-full sm:w-auto">
								<input class="input input-sm input-bordered w-full sm:w-48" type="search" placeholder="搜索单号、车辆、产品..." bind:value={outboundSearch} />
								<button class="btn btn-sm btn-ghost border-base-300 border" on:click={loadAllData}>
									<Icon icon="mdi:refresh" class="text-base" />
								</button>
							</div>
						</div>
						
						<!-- Status Tabs Filter -->
						<div class="flex flex-wrap gap-1 border-t border-base-300/40 pt-2.5">
							{#each ["全部", "待发货", "已发货", "运输中", "已签收"] as st}
								<button 
									type="button" 
									class="btn btn-xs rounded-full px-3 {outboundStatusFilter === st ? 'btn-primary' : 'btn-ghost text-base-content/75'}"
									on:click={() => outboundStatusFilter = st}
								>
									{st}
								</button>
							{/each}
						</div>
					</div>

					<div class="overflow-x-auto min-h-[400px]">
						{#if filteredOutbounds.length === 0}
							<div class="text-center py-20 text-sm text-base-content/40">没有匹配的出库发货单</div>
						{:else}
							<table class="table table-sm table-zebra w-full text-xs">
								<thead>
									<tr class="bg-base-200/25">
										<th class="py-2.5 pl-4">出库单号</th>
										<th>项目/客户</th>
										<th>成品及数量</th>
										<th>盛具包装</th>
										<th>派车单/状态</th>
										<th>操作</th>
									</tr>
								</thead>
								<tbody>
									{#each filteredOutbounds as out}
										<tr class="hover">
											<td class="pl-4 py-3">
												<div class="font-mono text-primary font-bold">{out.outbound_code}</div>
												<div class="font-mono text-[9px] text-base-content/40 block mt-0.5">关联计划: {out.delivery_code}</div>
											</td>
											<td>
												<span class="font-semibold block">{out.project_name}</span>
												<span class="text-[10px] text-base-content/50 block mt-0.5">{out.customer_name}</span>
											</td>
											<td>
												<span class="font-semibold block">{out.material_name}</span>
												<span class="font-mono text-[10px] text-base-content/55 block">{out.material_code}</span>
												<span class="text-xs font-bold text-base-content/95 block mt-0.5">数量: <strong class="text-primary">{out.qty}</strong> 件</span>
											</td>
											<td>
												<span class="badge badge-sm badge-outline font-semibold">{out.container_name || "托盘"}</span>
												<span class="block text-xs font-bold mt-1 text-primary-content bg-primary/10 rounded px-1.5 py-0.5 inline-block">{out.container_qty} 箱/托</span>
											</td>
											<td>
												{#if out.dispatch_code}
													<span class="font-mono text-xs text-secondary block font-semibold">{out.dispatch_code}</span>
												{:else}
													<span class="text-base-content/40 block">-</span>
												{/if}
												<div class="mt-1 flex items-center gap-1.5">
													<span class="badge badge-xs font-bold py-1.5 {
														out.status === '已签收' ? 'badge-success text-white' : 
														out.status === '运输中' ? 'badge-primary text-white' : 
														out.status === '已发货' ? 'badge-info text-white' : 'badge-neutral'
													}">{out.status}</span>
													<span class="badge badge-xs font-bold py-1.5 {out.print_status === '已打印' ? 'badge-success text-white' : 'badge-ghost'}">{out.print_status}</span>
												</div>
											</td>
											<td>
												<div class="dropdown dropdown-left">
													<button tabindex="0" class="btn btn-xs btn-outline border-base-300 gap-0.5">
														操作
														<Icon icon="mdi:chevron-down" />
													</button>
													<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
													<ul tabindex="0" class="dropdown-content menu p-1.5 shadow bg-base-100 rounded-box w-36 border border-base-300 z-10 text-xs gap-0.5">
														<li>
															<button class="text-primary gap-1" on:click={() => openPrintModal(out)}>
																<Icon icon="mdi:printer" />
																打印发货单
															</button>
														</li>
														<li>
															<button class="text-secondary gap-1" on:click={() => openAssignModal(out)}>
																<Icon icon="mdi:truck-outline" />
																分派车辆
															</button>
														</li>
														{#if out.status !== "已签收"}
															<li>
																<button class="text-success gap-1" on:click={() => updateOutboundStatus(out, "已签收")}>
																	<Icon icon="mdi:check-bold" />
																	手动签收
																</button>
															</li>
														{/if}
													</ul>
												</div>
											</td>
										</tr>
									{/each}
								</tbody>
							</table>
						{/if}
					</div>
				</section>
			</div>
		{:else if activeTab === "vehicles"}
			<!-- TAB 2: VEHICLES & TRANSPORTATION -->
			<div class="grid grid-cols-1 lg:grid-cols-[1.1fr_0.9fr] gap-6 items-start">
				
				<!-- Left panel: Dispatch lists -->
				<section class="card border border-base-300 bg-base-100 shadow-sm overflow-hidden">
					<div class="bg-base-200/40 px-5 py-4 border-b border-base-300 flex flex-wrap items-center justify-between gap-3">
						<div>
							<h2 class="text-base font-bold flex items-center gap-1.5">
								<Icon icon="mdi:truck-delivery-outline" class="text-primary text-lg" />
								物流车辆与派车安排
							</h2>
							<p class="text-xs text-base-content/50 mt-0.5">管理运输大货车排期并跟踪起运/签收物流进度</p>
						</div>
						<div class="flex gap-2 w-full sm:w-auto">
							<input class="input input-sm input-bordered w-full sm:w-40" type="search" placeholder="车牌、司机、承运商..." bind:value={vehicleSearch} />
							<button class="btn btn-sm btn-primary gap-1" on:click={() => openVehicleModal()}>
								<Icon icon="mdi:plus" />
								新增派车
							</button>
						</div>
					</div>

					<div class="p-4 grid gap-4 grid-cols-1 md:grid-cols-2">
						{#if filteredVehicles.length === 0}
							<div class="text-center py-20 text-sm text-base-content/40 col-span-2">暂无派车计划</div>
						{:else}
							{#each filteredVehicles as vd}
								{@const isSelected = selectedVehicleCode === vd.dispatch_code}
								<div 
									class="border rounded-xl p-4 cursor-pointer hover:shadow transition relative flex flex-col justify-between {
										isSelected ? 'border-primary bg-primary/5 ring-1 ring-primary' : 'border-base-300 bg-base-100'
									}"
									role="button"
									tabindex="0"
									on:click={() => selectedVehicleCode = vd.dispatch_code}
									on:keydown={(event) => {
										if (event.key === "Enter" || event.key === " ") {
											event.preventDefault();
											selectedVehicleCode = vd.dispatch_code;
										}
									}}
								>
									<div>
										<div class="flex justify-between items-start">
											<span class="font-mono text-[10px] text-base-content/50 font-bold block">{vd.dispatch_code}</span>
											<span class="badge badge-sm font-bold {
												vd.status === '已签收' ? 'badge-success text-white' :
												vd.status === '在途' ? 'badge-primary text-white' :
												vd.status === '已取消' ? 'badge-neutral' : 'badge-warning text-white'
											}">{vd.status}</span>
										</div>

										<h3 class="text-lg font-black tracking-tight mt-2 flex items-center gap-1">
											<Icon icon="mdi:truck" class="text-primary text-lg" />
											{vd.license_plate}
										</h3>

										<div class="grid grid-cols-2 gap-x-2 gap-y-1 mt-3 text-xs text-base-content/75">
											<div>司机: <strong class="font-bold">{vd.driver_name}</strong></div>
											<div>电话: <span class="font-mono">{vd.driver_phone || "-"}</span></div>
											<div>承运商: <span>{vd.carrier || "-"}</span></div>
											<div>载重: <span class="font-mono font-bold text-primary">{vd.load_weight} 吨</span></div>
										</div>

										<div class="mt-3 flex items-center gap-1.5 text-xs">
											<Icon icon="mdi:calendar" class="text-base-content/50" />
											<span>发货日期: <strong class="font-bold">{vd.shipping_date}</strong></span>
										</div>

										{#if vd.remark}
											<p class="text-[10px] text-base-content/50 bg-base-200/50 p-1.5 rounded mt-2 border border-base-300/30 truncate">{vd.remark}</p>
										{/if}
									</div>

									<div class="flex items-center justify-end gap-1.5 border-t border-base-300/40 pt-3.5 mt-4">
										<button class="btn btn-xs btn-outline btn-ghost border-base-300" on:click|stopPropagation={() => openVehicleModal(vd)}>
											<Icon icon="mdi:pencil" class="text-[10px]" />
										</button>
										<button class="btn btn-xs btn-outline btn-error btn-ghost border-transparent" on:click|stopPropagation={() => deleteVehicle(vd)}>
											<Icon icon="mdi:trash-can-outline" class="text-[10px]" />
										</button>
										{#if vd.status === "待发车"}
											<button class="btn btn-xs btn-primary font-bold ml-auto" on:click|stopPropagation={() => updateVehicleStatus(vd, "在途")}>
												一键发车
											</button>
										{:else if vd.status === "在途"}
											<button class="btn btn-xs btn-success text-white font-bold ml-auto" on:click|stopPropagation={() => updateVehicleStatus(vd, "已签收")}>
												确认到达签收
											</button>
										{/if}
									</div>
								</div>
							{/each}
						{/if}
					</div>
				</section>

				<!-- Right panel: Vehicle Goods details -->
				<section class="card border border-base-300 bg-base-100 shadow-sm overflow-hidden flex flex-col min-h-[450px]">
					{#if !selectedVehicleCode}
						<div class="text-center py-32 text-sm text-base-content/40">选择左侧运单查看装车发货明细</div>
					{:else}
						{@const selectedVD = vehicles.find(v => v.dispatch_code === selectedVehicleCode)}
						<div class="bg-base-200/40 px-5 py-4 border-b border-base-300 shrink-0">
							<div class="flex items-center justify-between">
								<h2 class="text-base font-bold flex items-center gap-1.5">
									<Icon icon="mdi:truck-outline" class="text-secondary text-lg" />
									派车单：{selectedVehicleCode}
								</h2>
								{#if selectedVD}
									<span class="badge font-bold py-1 px-2.5 {
										selectedVD.status === '已签收' ? 'badge-success text-white' :
										selectedVD.status === '在途' ? 'badge-primary text-white' :
										selectedVD.status === '已取消' ? 'badge-neutral' : 'badge-warning text-white'
									}">{selectedVD.status}</span>
								{/if}
							</div>
							{#if selectedVD}
								<div class="text-xs text-base-content/50 mt-1">
									车牌：{selectedVD.license_plate} | 司机：{selectedVD.driver_name} ({selectedVD.driver_phone})
								</div>
							{/if}
						</div>

						<div class="bg-base-100 border-b border-base-300 p-4 shrink-0 grid grid-cols-2 gap-4 text-center">
							<div class="bg-primary/5 rounded-lg p-2.5 border border-primary/10">
								<div class="text-[10px] text-base-content/50 font-semibold">本次装载总量</div>
								<div class="text-xl font-black text-primary mt-1">{totalVehicleItems} <span class="text-xs font-normal">件</span></div>
							</div>
							<div class="bg-secondary/5 rounded-lg p-2.5 border border-secondary/10">
								<div class="text-[10px] text-base-content/50 font-semibold">本次包装包数</div>
								<div class="text-xl font-black text-secondary mt-1">{totalVehiclePackages} <span class="text-xs font-normal">箱/托</span></div>
							</div>
						</div>

						<div class="flex-1 overflow-y-auto">
							<div class="p-4 space-y-3">
								<h4 class="text-xs font-bold text-base-content/70 flex items-center gap-1 border-b border-base-300 pb-1.5">
									<Icon icon="mdi:package-variant" />
									已配载出库单 ({vehicleOrders.length})
								</h4>
								{#if vehicleOrders.length === 0}
									<div class="text-center py-20 text-xs text-base-content/40 space-y-2">
										<p>该车辆暂未分配任何出库单。</p>
										<p class="text-[10px] opacity-75">请返回“出库发货管理”Tab，选中出库单进行“分配车辆”操作。</p>
									</div>
								{:else}
									{#each vehicleOrders as order}
										<div class="border border-base-300 rounded-lg p-3 hover:shadow-sm bg-base-100 flex items-start justify-between">
											<div class="text-xs space-y-1">
												<div class="font-mono text-primary font-bold">{order.outbound_code}</div>
												<div>项目/客户: <strong class="font-semibold">{order.project_name}</strong> ({order.customer_name})</div>
												<div>成品名称: <span>{order.material_name}</span></div>
												<div class="text-base-content/60">
													数量: <span class="font-bold text-primary">{order.qty}</span> 件 | 
													包装: <span class="font-bold text-secondary">{order.container_qty}</span> {order.container_type || '托'}
												</div>
											</div>
											<div class="flex flex-col items-end gap-1.5">
												<span class="badge badge-xs font-bold py-1.5 {
													order.status === '已签收' ? 'badge-success text-white' :
													order.status === '运输中' ? 'badge-primary text-white' : 'badge-ghost'
												}">{order.status}</span>
												<!-- Remove from vehicle -->
												<button 
													class="btn btn-xs btn-ghost text-error btn-square hover:bg-error/10" 
													title="取消配载"
													on:click={() => updateOutboundStatus(order, "待发货")}
												>
													<Icon icon="mdi:close-circle-outline" class="text-lg" />
												</button>
											</div>
										</div>
									{/each}
								{/if}
							</div>
						</div>
					{/if}
				</section>
			</div>
		{:else if activeTab === "containers"}
			<!-- TAB 3: CONTAINERS & STANDARDS -->
			<div class="grid grid-cols-1 lg:grid-cols-[1.1fr_0.9fr] gap-6 items-start">
				
				<!-- Containers Ledger -->
				<section class="card border border-base-300 bg-base-100 shadow-sm overflow-hidden">
					<div class="bg-base-200/40 px-5 py-4 border-b border-base-300 flex flex-wrap items-center justify-between gap-3">
						<div>
							<h2 class="text-base font-bold flex items-center gap-1.5">
								<Icon icon="mdi:card-account-details-outline" class="text-primary text-lg" />
								物流循环盛具档案库
							</h2>
							<p class="text-xs text-base-content/50 mt-0.5">维护托盘、纸箱、铁卡等公用或专用物流盛具的理化规格参数</p>
						</div>
						<button class="btn btn-sm btn-primary gap-1" on:click={() => openContainerModal()}>
							<Icon icon="mdi:plus" />
							新增盛具
						</button>
					</div>

					<div class="overflow-x-auto">
						{#if containers.length === 0}
							<div class="text-center py-20 text-sm text-base-content/40">暂无盛具档案</div>
						{:else}
							<table class="table table-sm table-zebra w-full text-xs">
								<thead>
									<tr class="bg-base-200/25">
										<th class="py-2.5 pl-4">盛具编码</th>
										<th>名称</th>
										<th>类型</th>
										<th class="text-right">最大载重 (kg)</th>
										<th>长x宽x高 (mm)</th>
										<th>操作</th>
									</tr>
								</thead>
								<tbody>
									{#each containers as c}
										<tr class="hover">
											<td class="font-mono text-primary font-bold pl-4 py-3">{c.container_code}</td>
											<td class="font-semibold">{c.container_name}</td>
											<td>
												<span class="badge badge-sm badge-outline">{c.container_type}</span>
											</td>
											<td class="text-right font-mono font-bold text-amber-700">{c.max_weight}</td>
											<td class="font-mono text-base-content/65">{c.dimensions || "-"}</td>
											<td>
												<div class="flex items-center gap-1.5">
													<button class="btn btn-xs btn-outline btn-ghost border-base-300" on:click={() => openContainerModal(c)}>
														<Icon icon="mdi:pencil" class="text-[10px]" />
													</button>
													<button class="btn btn-xs btn-outline btn-error btn-ghost border-transparent" on:click={() => deleteContainer(c)}>
														<Icon icon="mdi:trash-can-outline" class="text-[10px]" />
													</button>
												</div>
											</td>
										</tr>
									{/each}
								</tbody>
							</table>
						{/if}
					</div>
				</section>

				<!-- Packing Standards -->
				<section class="card border border-base-300 bg-base-100 shadow-sm overflow-hidden">
					<div class="bg-base-200/40 px-5 py-4 border-b border-base-300 flex flex-wrap items-center justify-between gap-3">
						<div>
							<h2 class="text-base font-bold flex items-center gap-1.5">
								<Icon icon="mdi:package-variant" class="text-secondary text-lg" />
								成品标准装箱参数配置
							</h2>
							<p class="text-xs text-base-content/50 mt-0.5">定义成品物料在不同盛具下的标准包装数量上限</p>
						</div>
						<button class="btn btn-sm btn-secondary text-white gap-1" on:click={() => openStandardModal()}>
							<Icon icon="mdi:plus" />
							添加标准
						</button>
					</div>

					<div class="overflow-x-auto">
						{#if standards.length === 0}
							<div class="text-center py-20 text-sm text-base-content/40">暂无包装标准定义</div>
						{:else}
							<table class="table table-sm table-zebra w-full text-xs">
								<thead>
									<tr class="bg-base-200/25">
										<th class="py-2.5 pl-4">成品物料</th>
										<th>包装盛具</th>
										<th class="text-right">标准装箱数</th>
										<th>说明备注</th>
										<th>操作</th>
									</tr>
								</thead>
								<tbody>
									{#each standards as std}
										{@const container = containers.find(c => c.container_code === std.container_code)}
										<tr class="hover">
											<td class="pl-4 py-3">
												<span class="font-semibold block">{std.material_name}</span>
												<span class="font-mono text-[10px] text-base-content/50 block mt-0.5">{std.material_code}</span>
											</td>
											<td>
												<span class="font-semibold block text-primary">{container?.container_name || std.container_code}</span>
												<span class="font-mono text-[9px] text-base-content/40 block mt-0.5">{std.container_code}</span>
											</td>
											<td class="text-right font-black text-sm text-primary pr-4">{std.standard_qty}</td>
											<td class="text-base-content/65 max-w-[150px] truncate" title={std.remark}>{std.remark || "-"}</td>
											<td>
												<div class="flex items-center gap-1.5">
													<button class="btn btn-xs btn-outline btn-ghost border-base-300" on:click={() => openStandardModal(std)}>
														<Icon icon="mdi:pencil" class="text-[10px]" />
													</button>
													<button class="btn btn-xs btn-outline btn-error btn-ghost border-transparent" on:click={() => deleteStandard(std)}>
														<Icon icon="mdi:trash-can-outline" class="text-[10px]" />
													</button>
												</div>
											</td>
										</tr>
									{/each}
								</tbody>
							</table>
						{/if}
					</div>
				</section>
			</div>
		{/if}

	</main>
</div>

<!-- ==========================================
     MODALS SECTION
     ========================================== -->

<!-- 1. DOWN-PUSH OUTBOUND ORDER MODAL -->
{#if isOutboundModalOpen && selectedDelivery}
	<div class="modal modal-open">
		<div class="modal-box rounded-2xl max-w-lg border border-base-300">
			<h3 class="font-black text-lg flex items-center gap-2 text-primary border-b border-base-300 pb-3">
				<Icon icon="mdi:package-variant-closed" />
				下推生成销售出库单
			</h3>
			
			<div class="py-4 space-y-4 text-sm">
				<div class="bg-base-200/50 rounded-xl p-3 border border-base-300/40 grid grid-cols-2 gap-y-2 text-xs">
					<div>计划编号: <span class="font-mono font-bold text-base-content">{selectedDelivery.delivery_code}</span></div>
					<div>计划交期: <span class="font-mono font-bold text-base-content">{selectedDelivery.delivery_date}</span></div>
					<div>项目名称: <span class="font-semibold text-base-content">{selectedDelivery.project_name}</span></div>
					<div>客户名称: <span class="font-semibold text-base-content">{selectedDelivery.customer_name}</span></div>
					<div class="col-span-2 border-t border-base-300/40 pt-2 mt-1">
						成品物料: <span class="font-bold text-primary">{selectedDelivery.material_name}</span> 
						<span class="font-mono text-[10px] text-base-content/50">({selectedDelivery.material_code})</span>
					</div>
					<div class="col-span-2">
						发货总数: <strong class="text-sm font-black text-primary">{selectedDelivery.delivery_qty}</strong> 件
					</div>
				</div>

				<!-- Container Selecting -->
				<div class="form-control w-full">
					<!-- svelte-ignore a11y_label_has_associated_control -->
					<label class="label"><span class="label-text font-bold">选择包装盛具</span></label>
					<select class="select select-bordered select-sm w-full" bind:value={selectedContainerCode}>
						<option value="" disabled>-- 选择盛具 --</option>
						{#each containers as c}
							<option value={c.container_code}>{c.container_name} ({c.container_type})</option>
						{/each}
					</select>
				</div>

				<!-- Packing standard summary details -->
				<div class="bg-primary/5 border border-primary/10 rounded-xl p-3 text-xs space-y-2">
					<div class="font-bold text-primary flex items-center gap-1">
						<Icon icon="mdi:calculator-variant" />
						标准装箱折算说明
					</div>
					{#if matchingStandard}
						<p>该成品在 <span class="font-semibold">{matchingStandard.container_code}</span> 下的标准容量为：<strong>{matchingStandard.standard_qty}</strong> 件/箱。</p>
						{@const fullBoxes = Math.floor(selectedDelivery.delivery_qty / matchingStandard.standard_qty)}
						{@const tailPieces = selectedDelivery.delivery_qty % matchingStandard.standard_qty}
						<p class="font-semibold text-primary">
							本次发货折算盛具数量为：
							<span class="text-sm font-black underline">{computedContainerQty}</span> 
							箱/托 (其中包含 {fullBoxes} 满箱 + {tailPieces > 0 ? `1尾箱${tailPieces}件` : '0尾箱'})
						</p>
					{:else}
						<p class="text-base-content/60">此成品在该盛具下尚未定义标准装箱参数，系统使用默认系数 (10台/箱) 进行估算：</p>
						<p class="font-semibold text-secondary">自动折算需约 <span class="text-sm font-black">{computedContainerQty}</span> 个盛具。</p>
					{/if}
				</div>

				<!-- Container Quantity Adjusting -->
				<div class="form-control w-full">
					<!-- svelte-ignore a11y_label_has_associated_control -->
					<label class="label"><span class="label-text font-bold">最终盛具箱数 (可微调)</span></label>
					<input type="number" min="1" class="input input-sm input-bordered w-full font-mono font-bold text-primary" bind:value={computedContainerQty} />
				</div>

				<div class="grid grid-cols-2 gap-4">
					<div class="form-control w-full">
						<!-- svelte-ignore a11y_label_has_associated_control -->
						<label class="label"><span class="label-text">发货经办人</span></label>
						<input type="text" class="input input-sm input-bordered w-full" bind:value={outboundOperator} />
					</div>
					<div class="form-control w-full">
						<!-- svelte-ignore a11y_label_has_associated_control -->
						<label class="label"><span class="label-text">出库单备注</span></label>
						<input type="text" placeholder="选填，特殊说明..." class="input input-sm input-bordered w-full" bind:value={outboundRemark} />
					</div>
				</div>
			</div>

			<div class="modal-action border-t border-base-300 pt-3">
				<button class="btn btn-sm btn-ghost" on:click={() => isOutboundModalOpen = false}>取消</button>
				<button class="btn btn-sm btn-primary" on:click={submitOutbound}>确认下推生成</button>
			</div>
		</div>
	</div>
{/if}

<!-- 2. ASSIGN VEHICLE MODAL -->
{#if isAssignModalOpen && assignOrder}
	<div class="modal modal-open">
		<div class="modal-box rounded-2xl max-w-sm border border-base-300">
			<h3 class="font-black text-lg flex items-center gap-1 text-primary border-b border-base-300 pb-3">
				<Icon icon="mdi:truck" />
				出库单指派发运车辆
			</h3>
			
			<div class="py-4 space-y-4 text-xs">
				<div class="bg-base-200/50 p-2.5 rounded-lg border border-base-300/40">
					<div>出库单号：<strong class="font-mono text-primary">{assignOrder.outbound_code}</strong></div>
					<div>物料规格：<span>{assignOrder.material_name}</span></div>
					<div>发货数量：<strong>{assignOrder.qty}</strong> 件 ({assignOrder.container_qty} 箱/托)</div>
				</div>

				<div class="form-control w-full">
					<!-- svelte-ignore a11y_label_has_associated_control -->
					<label class="label"><span class="label-text font-bold text-xs">选择物流派车计划</span></label>
					<select class="select select-bordered select-sm w-full font-mono text-xs" bind:value={selectedDispatchCode}>
						<option value="">-- 暂不派车 (自主提货/待安排) --</option>
						{#each vehicles as v}
							<option value={v.dispatch_code}>
								[{v.dispatch_code}] {v.license_plate} - {v.driver_name} ({v.status})
							</option>
						{/each}
					</select>
					<p class="text-[10px] text-base-content/40 mt-1.5">分派车辆发货后，系统将自动产生 Finished Goods 成品出库记录并相应抵扣扣减成品区总台账库存数量。</p>
				</div>
			</div>

			<div class="modal-action border-t border-base-300 pt-3">
				<button class="btn btn-sm btn-ghost" on:click={() => isAssignModalOpen = false}>取消</button>
				<button class="btn btn-sm btn-primary" on:click={submitAssign}>确认分派发运</button>
			</div>
		</div>
	</div>
{/if}

<!-- 3. PRINT INVOICE DIALOG PREVIEW -->
{#if isPrintModalOpen && printOrder}
	{@const vehicleInfo = vehicles.find(v => v.dispatch_code === printOrder!.dispatch_code)}
	<div class="modal modal-open">
		<div class="modal-box rounded-2xl max-w-4xl border border-base-300 bg-base-100 flex flex-col h-[90vh]">
			<div class="flex items-center justify-between border-b border-base-300 pb-3 shrink-0">
				<h3 class="font-black text-lg flex items-center gap-1 text-primary">
					<Icon icon="mdi:printer" />
					发货单打印预览 (A4 标准格式)
				</h3>
				<button class="btn btn-sm btn-ghost btn-square" on:click={() => isPrintModalOpen = false}>
					<Icon icon="mdi:close" />
				</button>
			</div>

			<!-- Printable Sheet Area -->
			<div class="flex-1 overflow-y-auto p-6 bg-base-200">
				<!-- Simulated A4 Paper Card -->
				<div class="bg-white text-black p-8 shadow-md rounded-lg mx-auto w-full max-w-[760px] font-sans text-xs border border-gray-300">
					
					<div class="border-2 border-black p-5 space-y-5">
						<!-- Banner header -->
						<div class="flex justify-between items-start border-b border-black pb-3">
							<div>
								<h1 class="text-xl font-bold tracking-wider">销售出库发货单</h1>
								<p class="text-[10px] text-gray-500 mt-0.5">SALES OUTBOUND DELIVERY NOTE</p>
							</div>
							<div class="text-right">
								<div class="font-mono text-sm font-bold">发货单号: {printOrder.outbound_code}</div>
								<div class="text-[10px] text-gray-500 mt-0.5">发货日期: {printOrder.outbound_date || dateStr()}</div>
							</div>
						</div>

						<!-- Info fields -->
						<div class="grid grid-cols-2 gap-4 text-[11px] leading-relaxed">
							<div class="space-y-1">
								<div><strong>客户名称：</strong>{printOrder.customer_name}</div>
								<div><strong>项目名称：</strong>{printOrder.project_name}</div>
								<div><strong>收货地址：</strong>华东/华南客户交货指定地点</div>
								<div><strong>关联交期计划：</strong>{printOrder.delivery_code}</div>
							</div>
							<div class="space-y-1">
								<div><strong>承运商：</strong>{vehicleInfo?.carrier || "自主运输/商定"}</div>
								<div><strong>运输车辆：</strong>{vehicleInfo?.license_plate || "未指定"}</div>
								<div><strong>司机姓名：</strong>{vehicleInfo?.driver_name || "未指定"}</div>
								<div><strong>联系电话：</strong>{vehicleInfo?.driver_phone || "未指定"}</div>
							</div>
						</div>

						<!-- Goods Table -->
						<table class="w-full text-[11px] text-black border border-black border-collapse mt-2">
							<thead>
								<tr class="border-b border-black bg-gray-100 font-bold">
									<th class="border border-black py-2 pl-2 text-left">序号</th>
									<th class="border border-black py-2 text-left">成品物料编码</th>
									<th class="border border-black py-2 text-left">成品名称/规格</th>
									<th class="border border-black py-2 text-right pr-2">发货数量 (件)</th>
									<th class="border border-black py-2 text-left pl-2">包装盛具</th>
									<th class="border border-black py-2 text-right pr-2">盛具数量</th>
									<th class="border border-black py-2 text-left pl-2">备注</th>
								</tr>
							</thead>
							<tbody>
								<tr>
									<td class="border border-black py-2 pl-2">1</td>
									<td class="border border-black py-2 font-mono">{printOrder.material_code}</td>
									<td class="border border-black py-2 font-bold">{printOrder.material_name}</td>
									<td class="border border-black py-2 text-right pr-2 font-bold">{printOrder.qty}</td>
									<td class="border border-black py-2 pl-2">{printOrder.container_name || "托盘"}</td>
									<td class="border border-black py-2 text-right pr-2 font-bold">{printOrder.container_qty} 箱/托</td>
									<td class="border border-black py-2 pl-2">{printOrder.remark || "-"}</td>
								</tr>
							</tbody>
						</table>

						<!-- Footnotes -->
						<div class="text-[9px] text-gray-500 leading-normal mt-4 space-y-0.5">
							<p>1. 本单据为发运及客户仓库入库接收联，请司机确保客户收货部门人员签字签收，并将一联回单反馈财务。</p>
							<p>2. 发货物品在出库装车及到达签收时，应核实包装完整、无倾斜损伤异常。</p>
						</div>

						<!-- Signs -->
						<div class="flex justify-between items-end pt-8">
							<div class="flex gap-8 text-[10px] leading-relaxed">
								<div class="space-y-4">
									<div>发货方签名：_____________</div>
									<div class="text-[9px] text-gray-400">日期：____年__月__日</div>
								</div>
								<div class="space-y-4">
									<div>送货人签名：_____________</div>
									<div class="text-[9px] text-gray-400">日期：____年__月__日</div>
								</div>
								<div class="space-y-4">
									<div>收货签收签名：___________</div>
									<div class="text-[9px] text-gray-400">日期：____年__月__日</div>
								</div>
							</div>

							<!-- QR and Barcode Visual Mock -->
							<div class="border border-black p-1.5 font-mono text-[8px] flex flex-col items-center bg-white">
								<div class="flex gap-0.5 h-6 w-24 bg-black items-stretch">
									<div class="w-0.5 bg-white"></div>
									<div class="w-1.5"></div>
									<div class="w-0.5 bg-white"></div>
									<div class="w-0.5"></div>
									<div class="w-1"></div>
									<div class="w-0.5 bg-white"></div>
									<div class="w-1.5"></div>
									<div class="w-0.5"></div>
									<div class="w-1"></div>
									<div class="w-1 bg-white"></div>
								</div>
								<span class="mt-1">{printOrder.outbound_code}</span>
							</div>
						</div>
					</div>

				</div>
			</div>

			<div class="modal-action border-t border-base-300 pt-3 shrink-0">
				<button class="btn btn-sm btn-ghost" on:click={() => isPrintModalOpen = false}>关闭</button>
				<button class="btn btn-sm btn-primary gap-1" on:click={printInvoice}>
					<Icon icon="mdi:printer" />
					立即打印
				</button>
			</div>
		</div>
	</div>
{/if}

<!-- 4. CONTAINER DIALOG (ADD/EDIT) -->
{#if isContainerModalOpen && editingContainer}
	<div class="modal modal-open">
		<div class="modal-box rounded-2xl max-w-sm border border-base-300">
			<h3 class="font-black text-lg flex items-center gap-1 text-primary border-b border-base-300 pb-3">
				<Icon icon="mdi:card-account-details-outline" />
				{editingContainer.id ? '编辑盛具档案' : '新增循环盛具'}
			</h3>
			
			<div class="py-4 space-y-3 text-sm">
				<div class="form-control w-full">
					<!-- svelte-ignore a11y_label_has_associated_control -->
					<label class="label"><span class="label-text">盛具唯一编码</span></label>
					<input type="text" placeholder="如 CON-PAL-001" disabled={!!editingContainer.id} class="input input-sm input-bordered w-full font-mono" bind:value={editingContainer.container_code} />
				</div>
				<div class="form-control w-full">
					<!-- svelte-ignore a11y_label_has_associated_control -->
					<label class="label"><span class="label-text">盛具名称</span></label>
					<input type="text" placeholder="如 加厚塑料托盘B型" class="input input-sm input-bordered w-full" bind:value={editingContainer.container_name} />
				</div>
				<div class="form-control w-full">
					<!-- svelte-ignore a11y_label_has_associated_control -->
					<label class="label"><span class="label-text">盛具分类</span></label>
					<select class="select select-bordered select-sm w-full" bind:value={editingContainer.container_type}>
						<option value="托盘">托盘 (Pallet)</option>
						<option value="纸箱">纸箱 (Box)</option>
						<option value="铁卡">铁卡 (Steel Rack)</option>
						<option value="周转箱">周转箱 (Tote Bin)</option>
					</select>
				</div>
				<div class="form-control w-full">
					<!-- svelte-ignore a11y_label_has_associated_control -->
					<label class="label"><span class="label-text">设计额定载重 (kg)</span></label>
					<input type="number" class="input input-sm input-bordered w-full" bind:value={editingContainer.max_weight} />
				</div>
				<div class="form-control w-full">
					<!-- svelte-ignore a11y_label_has_associated_control -->
					<label class="label"><span class="label-text">规格尺寸 (长x宽x高 mm)</span></label>
					<input type="text" placeholder="如 1200x1000x150" class="input input-sm input-bordered w-full" bind:value={editingContainer.dimensions} />
				</div>
				<div class="form-control w-full">
					<!-- svelte-ignore a11y_label_has_associated_control -->
					<label class="label"><span class="label-text">说明备注</span></label>
					<input type="text" class="input input-sm input-bordered w-full" bind:value={editingContainer.remark} />
				</div>
			</div>

			<div class="modal-action border-t border-base-300 pt-3">
				<button class="btn btn-sm btn-ghost" on:click={() => isContainerModalOpen = false}>取消</button>
				<button class="btn btn-sm btn-primary" on:click={saveContainer}>保存</button>
			</div>
		</div>
	</div>
{/if}

<!-- 5. STANDARD PACKING DIALOG (ADD/EDIT) -->
{#if isStandardModalOpen && editingStandard}
	<div class="modal modal-open">
		<div class="modal-box rounded-2xl max-w-sm border border-base-300">
			<h3 class="font-black text-lg flex items-center gap-1 text-primary border-b border-base-300 pb-3">
				<Icon icon="mdi:package-variant" />
				{editingStandard.id ? '编辑装箱标准' : '新增成品装箱标准'}
			</h3>
			
			<div class="py-4 space-y-3 text-sm">
				<div class="form-control w-full">
					<!-- svelte-ignore a11y_label_has_associated_control -->
					<label class="label"><span class="label-text">成品成品物料</span></label>
					<select class="select select-bordered select-sm w-full" bind:value={editingStandard.material_code}>
						<option value="PRD-CAB-001">高配控制柜 (PRD-CAB-001)</option>
						<option value="PRD-BOX-002">标准配电箱 (PRD-BOX-002)</option>
					</select>
				</div>
				<div class="form-control w-full">
					<!-- svelte-ignore a11y_label_has_associated_control -->
					<label class="label"><span class="label-text">选用运输盛具</span></label>
					<select class="select select-bordered select-sm w-full font-mono" bind:value={editingStandard.container_code}>
						{#each containers as c}
							<option value={c.container_code}>{c.container_name} ({c.container_code})</option>
						{/each}
					</select>
				</div>
				<div class="form-control w-full">
					<!-- svelte-ignore a11y_label_has_associated_control -->
					<label class="label"><span class="label-text">标准容量/装箱数 (件/箱)</span></label>
					<input type="number" min="1" class="input input-sm input-bordered w-full font-bold" bind:value={editingStandard.standard_qty} />
				</div>
				<div class="form-control w-full">
					<!-- svelte-ignore a11y_label_has_associated_control -->
					<label class="label"><span class="label-text">参数备注</span></label>
					<input type="text" placeholder="包装规格打带、扎紧或特殊码垛描述" class="input input-sm input-bordered w-full" bind:value={editingStandard.remark} />
				</div>
			</div>

			<div class="modal-action border-t border-base-300 pt-3">
				<button class="btn btn-sm btn-ghost" on:click={() => isStandardModalOpen = false}>取消</button>
				<button class="btn btn-sm btn-primary" on:click={saveStandard}>保存</button>
			</div>
		</div>
	</div>
{/if}

<!-- 6. VEHICLE DIALOG (ADD/EDIT) -->
{#if isVehicleModalOpen && editingVehicle}
	<div class="modal modal-open">
		<div class="modal-box rounded-2xl max-w-sm border border-base-300">
			<h3 class="font-black text-lg flex items-center gap-1 text-primary border-b border-base-300 pb-3">
				<Icon icon="mdi:truck" />
				{editingVehicle.id ? '编辑运输车辆运单' : '创建派车安排'}
			</h3>
			
			<div class="py-4 space-y-3 text-sm">
				{#if editingVehicle.dispatch_code}
					<div class="text-xs bg-base-200 p-2 rounded font-mono">
						派车单号：<strong>{editingVehicle.dispatch_code}</strong>
					</div>
				{/if}
				<div class="form-control w-full">
					<!-- svelte-ignore a11y_label_has_associated_control -->
					<label class="label"><span class="label-text">车牌号码</span></label>
					<input type="text" placeholder="如 苏E·88888" class="input input-sm input-bordered w-full font-bold" bind:value={editingVehicle.license_plate} />
				</div>
				<div class="grid grid-cols-2 gap-3">
					<div class="form-control w-full">
						<!-- svelte-ignore a11y_label_has_associated_control -->
						<label class="label"><span class="label-text">司机姓名</span></label>
						<input type="text" placeholder="如 张师傅" class="input input-sm input-bordered w-full font-bold" bind:value={editingVehicle.driver_name} />
					</div>
					<div class="form-control w-full">
						<!-- svelte-ignore a11y_label_has_associated_control -->
						<label class="label"><span class="label-text">司机电话</span></label>
						<input type="text" placeholder="138xxxxxxxx" class="input input-sm input-bordered w-full font-mono" bind:value={editingVehicle.driver_phone} />
					</div>
				</div>
				<div class="grid grid-cols-2 gap-3">
					<div class="form-control w-full">
						<!-- svelte-ignore a11y_label_has_associated_control -->
						<label class="label"><span class="label-text">承运物流公司</span></label>
						<input type="text" placeholder="如 顺丰供应链" class="input input-sm input-bordered w-full" bind:value={editingVehicle.carrier} />
					</div>
					<div class="form-control w-full">
						<!-- svelte-ignore a11y_label_has_associated_control -->
						<label class="label"><span class="label-text">车辆额定载重 (吨)</span></label>
						<input type="number" step="0.1" class="input input-sm input-bordered w-full" bind:value={editingVehicle.load_weight} />
					</div>
				</div>
				<div class="form-control w-full">
					<!-- svelte-ignore a11y_label_has_associated_control -->
					<label class="label"><span class="label-text">预计发车发货日期</span></label>
					<input type="date" class="input input-sm input-bordered w-full font-mono" bind:value={editingVehicle.shipping_date} />
				</div>
				<div class="form-control w-full">
					<!-- svelte-ignore a11y_label_has_associated_control -->
					<label class="label"><span class="label-text">运单初始状态</span></label>
					<select class="select select-bordered select-sm w-full" bind:value={editingVehicle.status}>
						<option value="待发车">待发车 (Pending Dispatch)</option>
						<option value="在途">在途运输 (In Transit)</option>
						<option value="已签收">到达签收 (Signed)</option>
						<option value="已取消">已取消 (Cancelled)</option>
					</select>
				</div>
				<div class="form-control w-full">
					<!-- svelte-ignore a11y_label_has_associated_control -->
					<label class="label"><span class="label-text">备注说明</span></label>
					<input type="text" class="input input-sm input-bordered w-full" bind:value={editingVehicle.remark} />
				</div>
			</div>

			<div class="modal-action border-t border-base-300 pt-3">
				<button class="btn btn-sm btn-ghost" on:click={() => isVehicleModalOpen = false}>取消</button>
				<button class="btn btn-sm btn-primary" on:click={saveVehicle}>保存</button>
			</div>
		</div>
	</div>
{/if}

<style>
	/* Print-specific stylesheet styling */
	@media print {
		/* Hide layout header, footer, tabs, modals background and action buttons during print */
		:global(body *) {
			visibility: hidden;
		}
		:global(.print-only), :global(.print-only *) {
			visibility: visible;
		}
		:global(.print-only) {
			position: absolute;
			left: 0;
			top: 0;
			width: 100%;
			margin: 0;
			padding: 0;
		}
	}
</style>
