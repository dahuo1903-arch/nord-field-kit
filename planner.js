"use strict";

const STORAGE_KEY = "nord-field-kit.v1";
const ACTIVITIES = {mixed: "轻徒步 / 城市观光", sightseeing: "观光", aurora: "等待极光", hike: "持续非技术徒步"};
const SURFACES = {wet: "雨雪 / 潮湿", ice: "结冰 / 压实积雪", dry: "干燥"};
const STATUSES = {owned: "已有", confirm: "待确认", buy: "待购买"};
const CATEGORIES = {
  shell: "防水外壳", fleece: "抓绒中层", insulation: "保暖外套", vest: "保暖马甲",
  base: "贴身层", softshell: "下装", overtrousers: "下装防护", leggings: "下装保暖",
  boots: "冬季鞋履", traction: "防滑", socks: "袜子", hat: "头部保暖",
  gloves: "手部保暖", neck: "颈面防护", light: "照明", walking: "轻便步行鞋",
  sun: "防晒用品", water: "补水用品", other: "其他",
};
const GEAR = [
  ["beta", "Arc’teryx Beta SL（L）", "shell", "owned"],
  ["tempest", "Montbell Tempest（XL）", "shell", "owned"],
  ["r2", "Patagonia R2 TechFace", "fleece", "owned"],
  ["power", "Houdini Power Up Jacket", "fleece", "owned"],
  ["down", "凯乐石 1000 蓬羽绒服", "insulation", "owned"],
  ["vest", "羽绒马甲", "vest", "owned"],
  ["boots-known", "大黄靴（具体型号待核实）", "boots", "confirm"],
  ["base", "速干 / 美利奴打底", "base", "confirm"],
  ["softshell", "冬季软壳裤", "softshell", "confirm"],
  ["overtrousers", "防水罩裤", "overtrousers", "buy"],
  ["leggings", "保暖打底裤", "leggings", "confirm"],
  ["boots", "防水保暖防滑冬季靴", "boots", "confirm"],
  ["traction", "适合结冰步道的防滑冰爪", "traction", "buy"],
  ["socks", "美利奴羊毛袜", "socks", "confirm"],
  ["hat", "保暖帽", "hat", "confirm"],
  ["gloves", "防风保暖手套", "gloves", "buy"],
  ["neck", "围脖 / 面罩", "neck", "confirm"],
  ["light", "头灯及备用电量", "light", "buy"],
];
const DEFAULT_PLAN = {destination: "iceland", activity: "mixed", temperature: -5, wind: 30, surface: "wet", budget: 200};
const CHECKLIST = [
  ["weather", "按实际目的地和日期查询官方天气、道路情况及安全警报。"],
  ["fit", "实际试穿全部分层，检查胸肩活动空间。"],
  ["down", "如携带羽绒服，核实实际充绒量及保暖性。"],
  ["boots", "核实鞋底在计划路面上的抓地能力。冰雪行程另核实鞋履防水性和保暖性。"],
  ["extras", "确认行程所需的防滑、照明、防晒或补水装备。"],
];
const SAFETY = "类别覆盖仅基于装备记录。请实际验证性能与合身度。登山、冰川和雪崩地形需要另行做安全评估。恶劣天气下按官方警报调整或取消行程。";
const RISK = "低温或强风已达到规划提醒阈值（≤ −15 °C 或 ≥ 60 km/h）。按实际官方预警考虑调整行程，并单独评估出行条件。";
const num = new Intl.NumberFormat("en-GB", {maximumFractionDigits: 2});
const weightFormat = new Intl.NumberFormat("en-GB", {maximumFractionDigits: 4});
const kgFormat = new Intl.NumberFormat("en-GB", {maximumFractionDigits: 5});
const money = new Intl.NumberFormat("en-GB", {style: "currency", currency: "GBP", minimumFractionDigits: 0, maximumFractionDigits: 2});

const $ = (id) => document.getElementById(id);
let state;
let editingId = null;
let undoAction = null;
let notificationTimeout;
let savedLocally = true;
let destinationRegion = "all";

function nonnegative(value) {
  if (value === "" || value === null || value === undefined) return null;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : null;
}

function load() {
  const defaults = {
    plan: {...DEFAULT_PLAN},
    gear: GEAR.map(([id, name, category, status]) => ({id, name, category, status, weight: null, price: null, packed: false})),
    checks: {},
  };
  let stored;
  try {
    stored = JSON.parse(localStorage.getItem(STORAGE_KEY));
  } catch {
    return defaults;
  }
  if (!stored || typeof stored !== "object") return defaults;
  const plan = {...defaults.plan, ...stored.plan};
  if (!Object.hasOwn(DESTINATIONS, plan.destination)) plan.destination = defaults.plan.destination;
  if (!Object.hasOwn(ACTIVITIES, plan.activity)) plan.activity = defaults.plan.activity;
  if (!Object.hasOwn(SURFACES, plan.surface)) plan.surface = defaults.plan.surface;
  const temperature = $("temperature");
  plan.temperature = Number.isInteger(plan.temperature) ? Math.max(Number(temperature.min), Math.min(Number(temperature.max), plan.temperature)) : defaults.plan.temperature;
  plan.wind = Number.isInteger(plan.wind) ? Math.max(0, Math.min(90, plan.wind)) : defaults.plan.wind;
  plan.budget = nonnegative(plan.budget);
  const gear = Array.isArray(stored.gear) ? stored.gear.filter((item) =>
    item && typeof item.id === "string" && typeof item.name === "string" &&
    Object.hasOwn(CATEGORIES, item.category) && Object.hasOwn(STATUSES, item.status)
  ).map((item) => ({...item, weight: nonnegative(item.weight), price: nonnegative(item.price), packed: item.packed === true})) : defaults.gear;
  const checks = CHECKLIST.reduce((result, [id]) => ({...result, [id]: stored.checks?.[id] === true}), {});
  return {plan, gear, checks};
}

function save() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    savedLocally = true;
  } catch {
    savedLocally = false;
  }
  $("save-note").textContent = savedLocally ? "当前规划自动保存在此浏览器" : "当前浏览器无法保存规划，请导出 TXT 留存";
}

function analyze(plan, gear) {
  const wet = plan.surface !== "dry";
  const ice = plan.surface === "ice";
  const warm = plan.temperature > 15 && !ice;
  const cold = !warm && (plan.temperature <= -5 || plan.activity === "aurora");
  const light = DESTINATIONS[plan.destination].nordicLight || plan.activity === "aurora";
  const high = plan.temperature <= -15 || plan.wind >= 60;
  const required = warm ? ["base", "walking", "sun", "water"] : ["base", "fleece", "shell", "softshell", "boots", "socks", "hat", "gloves"];
  if (cold) required.push("insulation", "leggings", "neck");
  if (warm && (wet || plan.wind >= 60)) required.push("shell");
  if (wet && (!warm || plan.activity === "hike")) required.push("overtrousers");
  if (ice) required.push("traction");
  if (light) required.push("light");

  const byCategory = new Map(required.map((key) => [key, []]));
  gear.forEach((item) => byCategory.get(item.category)?.push(item));
  const covered = [...byCategory.values()].filter((items) => items.some((item) => item.status === "owned")).length;
  const gaps = [...byCategory].filter(([, items]) => !items.some((item) => item.status === "owned")).map(([category, items]) => ({
    category, items, type: items.length && items.every((item) => item.status === "buy") ? "buy" : "confirm",
  }));
  const packed = gear.filter((item) => item.packed);
  const weighed = packed.filter((item) => item.weight !== null);
  const weight = weighed.reduce((sum, item) => sum + item.weight, 0) / 1000;
  const shopping = [...byCategory.values()].flat().filter((item) => item.status === "buy");
  const cost = shopping.reduce((pence, item) => pence + Math.round((item.price ?? 0) * 100), 0) / 100;
  return {cold, warm, wet, ice, light, high, required, byCategory, covered, gaps, packed, weighed, weight, shopping, cost};
}

function layerAdvice(plan, info) {
  const hiking = plan.activity === "hike";
  const aurora = plan.activity === "aurora";
  if (info.warm) {
    const layers = [
      ["L01", "BASE", "贴身层", "选轻薄、透气的衣物，长时间户外活动可优先考虑速干面料。"],
      ["L02", "ACTIVE", "活动中层", hiking ? "行进时穿轻薄衣物，停留或遇到风雨时按体感加层。" : "随身带一件轻薄长袖，方便应对温差或遮阳。"],
      ["L03", "INSULATION", "备用保暖层", "按行程最低气温决定是否带一件备用层，尤其是早晚出行或长时间停留。"],
      ["L04", "SHELL", "外壳", info.wet || plan.wind >= 60 ? "按风雨准备轻薄防风防水外壳，持续徒步时按需加防水罩裤。" : "晴暖天气可精简外壳，出发前复查降雨和阵风预报。"],
      ["L05", "LOWER & FEET", "下装与鞋履", "选透气易活动的下装和合脚的步行鞋。徒步鞋按路线地面选择。"],
    ];
    const notes = ["随身带水。长时间在户外时准备帽子、防晒霜等防晒用品。"];
    if (info.light) notes.push("夜间活动前准备头灯及备用电量。");
    return {layers, notes};
  }
  const layers = [
    ["L01", "BASE", "贴身层", "速干或美利奴羊毛打底，避免棉质。"],
    ["L02", "ACTIVE", "活动中层", hiking
      ? "R2 TechFace 或 Power Up 二选一。持续活动时及时散热，停留时再加保暖层。"
      : "R2 TechFace 或 Power Up 二选一，按活动强度和体感增减。"],
    ["L03", "INSULATION", "保暖层", info.cold
      ? "带上独立保暖层。凯乐石羽绒服适合干燥或停留时使用，出发前核实充绒量及防风性。"
      : "凯乐石羽绒服可作停留时的备用层，按体感使用并核实充绒量和防风性。"],
    ["L04", "SHELL", "外壳", info.wet
      ? "优先试穿 Montbell Tempest XL，为保暖层留空间。雨雪时用外壳挡风防水。"
      : "优先试穿 Montbell Tempest XL，为内层留空间。干燥时可按风况穿脱外壳。"],
    ["L05", "LOWER & FEET", "下装与鞋履",
      (info.cold ? "保暖打底裤配冬季软壳裤。" : "穿冬季软壳裤，按体感加保暖打底裤。") +
      (info.wet ? "按需加防水罩裤。" : "") + "核实鞋履保暖、防水及冰雪抓地能力。"],
  ];
  const notes = ["Beta SL L 曾有胸肩偏紧反馈。试穿整套分层，厚羽绒叠穿空间不足时可换外壳。"];
  if (info.cold) notes.push(aurora ? "等待极光时活动量低，准备保暖打底裤和围脖 / 面罩。" : "低温情景下准备保暖打底裤和围脖 / 面罩。");
  if (info.ice) notes.push("结冰或压实积雪路面，按步道和鞋履准备合适的防滑装备。");
  if (info.light) notes.push("准备头灯及备用电量。");
  return {layers, notes};
}

function temperatureLabel(value) {
  return (value < 0 ? "−" + Math.abs(value) : String(value)) + " °C";
}

function contextLabel(plan) {
  return [DESTINATIONS[plan.destination].label, ACTIVITIES[plan.activity], temperatureLabel(plan.temperature), plan.wind + " km/h", SURFACES[plan.surface]].join(" · ");
}

function itemStatus(item) {
  return item.status === "confirm" && item.id === "boots-known" ? "待确认适用性" : STATUSES[item.status];
}

function node(tag, className, value) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (value !== undefined) element.textContent = value;
  return element;
}

function normalizeDestinationSearch(value) {
  return value.toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "")
    .replaceAll("ø", "o").replaceAll("ł", "l").replaceAll("æ", "ae").replaceAll("ß", "ss");
}

function renderSelectedDestination() {
  $("destination-label").textContent = DESTINATIONS[state.plan.destination].label;
}

function renderDestinationResults() {
  const query = normalizeDestinationSearch($("destination-search").value.trim()).split(/[\s,，·/]+/u).filter(Boolean);
  const country = $("destination-country").value;
  const matches = Object.entries(DESTINATIONS).filter(([, destination]) => {
    if (country && destination.country !== country) return false;
    if (destinationRegion !== "all" && destination.group !== destinationRegion) return false;
    const terms = [destination.city, destination.name, destination.country, destination.aliases,
      DESTINATION_GROUPS[destination.group]].filter(Boolean);
    const searchable = normalizeDestinationSearch(terms.join(" "));
    return query.every((word) => searchable.includes(word));
  });
  const sections = Object.entries(DESTINATION_GROUPS).flatMap(([region, label]) => {
    const cities = matches.filter(([, destination]) => destination.group === region);
    if (!cities.length) return [];
    const group = node("div", "destination-group");
    const grid = node("div", "destination-grid");
    grid.append(...cities.map(([id, destination]) => {
      const choice = node("button", "destination-option");
      choice.type = "button";
      choice.dataset.destination = id;
      const meta = node("small", "", destination.name + " · " + destination.country);
      if (id === state.plan.destination) {
        choice.setAttribute("aria-current", "true");
        meta.append(" · ", node("b", "", "当前"));
      }
      choice.append(node("strong", "", destination.city), meta);
      return choice;
    }));
    group.append(node("h3", "", label), grid);
    return group;
  });
  $("destination-count").textContent = matches.length + " 个目的地";
  const emptyMessage = country || destinationRegion !== "all"
    ? "当前筛选没有匹配的地点，可以换一个关键词或筛选条件。"
    : "没有匹配的地点。试试中文、英文或国家名。";
  $("destination-results").replaceChildren(...(sections.length ? sections : [node("p", "empty", emptyMessage)]));
  $("destination-results").scrollTop = 0;
}

function selectDestination(id) {
  state.plan.destination = id;
  $("destination-dialog").close();
  renderSelectedDestination();
  save();
  update();
}

function initializeDestinations() {
  const search = $("destination-search");
  const filters = $("destination-filters");
  const countrySelect = $("destination-country");
  const results = $("destination-results");
  const regions = {all: "全部地区", ...DESTINATION_GROUPS};
  const destinations = Object.values(DESTINATIONS);
  const countryOrder = new Intl.Collator("zh-CN");
  const countries = [...new Set(destinations.map((destination) => destination.country))].sort(countryOrder.compare);
  $("destination-catalog-size").textContent = countries.length + " 个国家和地区 · " + destinations.length + " 个目的地";
  countries.forEach((country) => {
    const option = node("option", "", country);
    option.value = country;
    countrySelect.append(option);
  });
  Object.entries(regions).forEach(([id, label]) => {
    const button = node("button", "", label);
    button.type = "button";
    button.dataset.region = id;
    filters.append(button);
  });
  function filterRegion(id) {
    destinationRegion = id;
    [...filters.children].forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.region === id)));
    renderDestinationResults();
  }
  $("choose-destination").addEventListener("click", () => {
    search.value = "";
    countrySelect.value = "";
    filterRegion("all");
    $("destination-dialog").showModal();
  });
  $("close-destination").addEventListener("click", () => $("destination-dialog").close());
  filters.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-region]");
    if (!button) return;
    countrySelect.value = "";
    filterRegion(button.dataset.region);
  });
  countrySelect.addEventListener("change", () => {
    if (countrySelect.value) search.value = "";
    filterRegion("all");
  });
  search.addEventListener("input", renderDestinationResults);
  search.addEventListener("keydown", (event) => {
    if (event.isComposing) return;
    const choices = results.querySelectorAll("button[data-destination]");
    if (event.key === "Enter" && choices.length === 1) {
      event.preventDefault();
      selectDestination(choices[0].dataset.destination);
    }
    if (event.key === "ArrowDown" && choices.length) {
      event.preventDefault();
      choices[0].focus();
    }
  });
  results.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-destination]");
    if (button) selectDestination(button.dataset.destination);
  });
  renderSelectedDestination();
}

function statWithUnit(id, value, unit) {
  $(id).replaceChildren(value + " ", node("small", "", unit));
}

function renderStats(info) {
  $("coverage").textContent = info.covered + " / " + info.required.length;
  $("coverage-bar").style.width = info.covered / info.required.length * 100 + "%";
  statWithUnit("packed-count", num.format(info.packed.length), "件");
  $("packing-note").textContent = info.packed.length ? "已加入行李" : "勾选装备加入行李";
  statWithUnit("pack-weight", kgFormat.format(info.weight), "kg");
  const unweighed = info.packed.length - info.weighed.length;
  $("weight-note").textContent = info.packed.length === 0 ? "重量尚未录入" :
    (unweighed ? unweighed + " 件已打包装备未填写重量" : "已打包项目均已填写重量");
  $("purchase-cost").textContent = money.format(info.cost);
  const budget = state.plan.budget;
  const difference = budget === null ? 0 : Math.round((budget - info.cost) * 100) / 100;
  $("budget-note").textContent = budget === null ? "预算待填写" : "预算 " + money.format(budget) +
    (difference < 0 ? " · 超出 " + money.format(-difference) : " · 余 " + money.format(difference));
  $("budget-note").dataset.over = String(difference < 0);
}

function renderLayers(info, advice) {
  const plan = state.plan;
  $("temperature-value").textContent = temperatureLabel(plan.temperature);
  $("wind-value").textContent = plan.wind + " km/h";
  $("layer-scenario").textContent = contextLabel(plan);
  $("risk").hidden = !info.high;
  $("risk").replaceChildren(node("strong", "", "恶劣情景提醒"), document.createTextNode(RISK));
  $("layer-list").replaceChildren(...advice.layers.map(([code, english, title, description]) => {
    const row = node("li", "layer");
    const key = node("span", "layer-key");
    key.append(node("b", "", code), english);
    const details = node("div");
    details.append(node("h3", "", title), node("p", "", description));
    row.append(key, details);
    return row;
  }));
  $("scenario-notes").replaceChildren(...advice.notes.map((note) => node("li", "", note)));
}

function renderGear() {
  const search = $("gear-search").value.trim().toLocaleLowerCase();
  const filter = $("gear-filter").value;
  const visible = state.gear.filter((item) =>
    (filter === "all" || item.status === filter || (filter === "packed" && item.packed)) &&
    (item.name + " " + CATEGORIES[item.category]).toLocaleLowerCase().includes(search)
  );
  $("gear-count").textContent = (visible.length === state.gear.length ? state.gear.length : visible.length + " / " + state.gear.length) + " 件装备";
  $("empty-gear").hidden = visible.length > 0;
  $("gear-rows").replaceChildren(...visible.map((item) => {
    const row = node("tr");
    row.dataset.packed = String(item.packed);
    const toggleCell = node("td");
    const toggle = node("input");
    toggle.type = "checkbox";
    toggle.dataset.pack = item.id;
    toggle.checked = item.packed;
    toggle.setAttribute("aria-label", "打包 " + item.name);
    toggleCell.append(toggle);
    const status = node("td");
    status.append(node("span", "tag " + item.status, itemStatus(item)));
    const action = node("td");
    action.append(editButton(item, "编辑"));
    row.append(toggleCell, node("td", "", item.name), node("td", "", CATEGORIES[item.category]), status,
      node("td", "number", item.weight === null ? "—" : weightFormat.format(item.weight)),
      node("td", "number", item.price === null ? "—" : num.format(item.price)), action);
    return row;
  }));
}

function editButton(item, label) {
  const button = node("button", "edit", label);
  button.type = "button";
  button.dataset.edit = item.id;
  button.setAttribute("aria-label", label + " " + item.name);
  return button;
}

function gapDetails(gap) {
  const candidates = gap.items.filter((item) => item.status === gap.type);
  const primary = candidates.find((item) => item.id === gap.category) ?? candidates[0];
  const title = primary?.name ?? CATEGORIES[gap.category];
  let detail = "";
  if (gap.category === "boots" && gap.items.some((item) => item.id === "boots-known")) {
    detail = "核实大黄靴的保暖、防水和抓地能力";
  } else if (!primary) {
    detail = "装备库中缺少此类别";
  }
  return {primary, title, detail};
}

function gapRow(title, detail, control) {
  const row = node("li");
  const description = node("span", "", title);
  if (detail) description.append(node("small", "", detail));
  row.append(description, control);
  return row;
}

function gapGroup(type, label, rows) {
  const section = node("div", "gap-group");
  const heading = node("h3", "", label);
  heading.append(node("span", "tag " + type, rows.length));
  const list = node("ul");
  list.append(...rows);
  section.append(heading, list);
  return section;
}

function renderGaps(info) {
  $("gaps-context").textContent = DESTINATIONS[state.plan.destination].label + " · " + info.gaps.length + " 个未覆盖类别";
  const confirmationRows = info.gaps.filter((gap) => gap.type === "confirm").map((gap) => {
    const {primary, title, detail} = gapDetails(gap);
    const control = primary ? editButton(primary, "更新") : node("button", "edit", "添加");
    control.type = "button";
    if (!primary) control.dataset.add = gap.category;
    return gapRow(title, detail, control);
  });
  const shoppingRows = info.shopping.map((item) => gapRow(
    item.name, item.price === null ? "价格待查" : money.format(item.price), editButton(item, "更新"),
  ));
  const groups = [];
  if (confirmationRows.length) groups.push(gapGroup("confirm", "待确认", confirmationRows));
  if (shoppingRows.length) groups.push(gapGroup("buy", "待购买", shoppingRows));
  $("gap-list").replaceChildren(...(groups.length ? groups : [node("p", "empty", "当前情景的所需类别均有装备记录。")]));
  const noPrice = info.shopping.filter((item) => item.price === null).length;
  $("shopping-estimate").textContent = "待购已录入 " + money.format(info.cost) + (noPrice ? " · " + noPrice + " 件待购买装备未填写价格" : "");
  const optional = [];
  if (!info.ice) optional.push("结冰步道准备适用的防滑装备");
  if (!info.light) optional.push("极北户外活动或等待极光时准备头灯及备用电量");
  $("optional-gear").hidden = optional.length === 0;
  $("optional-gear").textContent = optional.join("。") + (optional.length ? "。" : "");
}

function renderDeparture() {
  const destination = DESTINATIONS[state.plan.destination];
  $("departure-count").textContent = CHECKLIST.filter(([id]) => state.checks[id]).length + " / " + CHECKLIST.length + " 已完成";
  const links = destination.links ?? [];
  $("official-destination").textContent = (links.length ? "官方出行信息 · " : "出行信息 · ") + destination.label;
  const items = links.map(([title, url]) => {
    const link = node("a", "", title);
    link.href = url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    return link;
  });
  if (!links.length) items.push(node("p", "official-hint", "出发前查询当地气象、交通部门发布的信息和安全警报。"));
  $("official-links").replaceChildren(...items);
}

function update() {
  const info = analyze(state.plan, state.gear);
  const advice = layerAdvice(state.plan, info);
  renderStats(info);
  renderLayers(info, advice);
  renderGaps(info);
  renderDeparture();
}

function openGear(item, category) {
  editingId = item?.id ?? null;
  $("dialog-title").textContent = item ? "编辑装备" : "新增装备";
  $("gear-name").value = item?.name ?? "";
  $("gear-category").value = item?.category ?? category ?? "other";
  $("gear-status").value = item?.status ?? (category ? "confirm" : "owned");
  $("gear-weight").value = item?.weight ?? "";
  $("gear-price").value = item?.price ?? "";
  $("remove-gear").hidden = !item;
  $("gear-name").setCustomValidity("");
  $("gear-dialog").showModal();
}

function notify(message, undo) {
  clearTimeout(notificationTimeout);
  undoAction = undo ?? null;
  $("notification").hidden = false;
  $("undo").hidden = !undoAction;
  $("dismiss-notification").hidden = !undoAction;
  $("status-message").textContent = message;
  if (!undoAction) notificationTimeout = setTimeout(closeNotification, 4000);
}

function closeNotification() {
  clearTimeout(notificationTimeout);
  $("notification").hidden = true;
  undoAction = null;
}

function submitGear(event) {
  event.preventDefault();
  const name = $("gear-name").value.trim();
  if (!name) {
    $("gear-name").setCustomValidity("请填写装备名称");
    $("gear-name").reportValidity();
    return;
  }
  const fields = {
    name,
    category: $("gear-category").value,
    status: $("gear-status").value,
    weight: nonnegative($("gear-weight").value),
    price: nonnegative($("gear-price").value),
  };
  const existing = state.gear.find((item) => item.id === editingId);
  if (existing) {
    Object.assign(existing, fields);
  } else {
    const id = globalThis.crypto?.randomUUID?.() ?? "gear-" + Date.now() + "-" + Math.random().toString(36).slice(2);
    state.gear.push({id, ...fields, packed: false});
  }
  $("gear-dialog").close();
  save();
  renderGear();
  update();
  const edited = [...$("gear-rows").querySelectorAll("[data-edit]")].find((button) => button.dataset.edit === editingId);
  (edited ?? $("add-gear")).focus({preventScroll: true});
  notify(existing ? "装备已更新" : "已加入装备库");
}

function removeGear() {
  const index = state.gear.findIndex((item) => item.id === editingId);
  if (index < 0) return;
  const [removed] = state.gear.splice(index, 1);
  $("gear-dialog").close();
  save();
  renderGear();
  update();
  $("add-gear").focus({preventScroll: true});
  notify("已删除 " + removed.name, () => {
    state.gear.splice(index, 0, removed);
    save();
    renderGear();
    update();
    notify("装备已恢复");
  });
}

function packRecommended() {
  const {byCategory} = analyze(state.plan, state.gear);
  const preferred = {shell: "tempest", fleece: "r2", insulation: "down"};
  let added = 0;
  byCategory.forEach((items, category) => {
    if (items.some((item) => item.packed)) return;
    const owned = items.filter((item) => item.status === "owned");
    const recommended = owned.find((item) => item.id === preferred[category]) ?? owned[0];
    if (!recommended) return;
    recommended.packed = true;
    added += 1;
  });
  save();
  renderGear();
  update();
  notify(added ? "已勾选 " + added + " 件已有推荐装备" : "当前情景没有更多可勾选的已有推荐装备");
}

function report() {
  const {plan, gear, checks} = state;
  const info = analyze(plan, gear);
  const {layers, notes} = layerAdvice(plan, info);
  const budget = plan.budget === null ? "待填写" : money.format(plan.budget);
  const gaps = info.gaps.flatMap((gap) => {
    const {primary, title, detail} = gapDetails(gap);
    const base = ["[" + STATUSES[gap.type] + "] " + title + (detail ? " · " + detail : "")];
    const alternatives = gap.items.filter((item) => item !== primary && item.status === gap.type && gap.category !== "boots");
    return base.concat(alternatives.map((item) => "[" + itemStatus(item) + "] " + item.name));
  });
  const totalNotes = [
    "类别覆盖 " + info.covered + " / " + info.required.length,
    "已打包 " + info.packed.length + " 件",
    "已录入重量 " + kgFormat.format(info.weight) + " kg · " + (info.packed.length - info.weighed.length) + " 件已打包装备未填写重量",
    "待购已录入 " + money.format(info.cost) + " · 预算 " + budget,
  ];
  return [
    ["出行情景", [contextLabel(plan), "手动设定的规划情景。出发前按实际日期查询官方信息。", ...(info.high ? [RISK] : [])]],
    ["分层穿搭", layers.map(([code, , title, description]) => code + " " + title + "｜" + description).concat(notes)],
    ["装备缺口", gaps.length ? gaps : ["当前情景的所需类别均有装备记录。"]],
    ["待购装备", info.shopping.length ? info.shopping.map((item) => item.name + " · " + (item.price === null ? "价格待查" : money.format(item.price))) : ["当前情景无待购装备记录。"]],
    ["打包清单", info.packed.length ? info.packed.map((item) => item.name + " · " + (item.weight === null ? "重量待测" : weightFormat.format(item.weight) + " g")) : ["尚未勾选装备。"]],
    ["统计", totalNotes],
    ["出发前检查", CHECKLIST.map(([id, label]) => (checks[id] ? "[✓] " : "[ ] ") + label).concat(SAFETY)],
  ];
}

function exportText() {
  const text = ["NORD｜北境户外装备规划器", ...report().map(([heading, lines]) => heading + "\n" + lines.join("\n"))].join("\n\n");
  const blob = new Blob(["\ufeff", text + "\n"], {type: "text/plain;charset=utf-8"});
  const url = URL.createObjectURL(blob);
  const trigger = node("a");
  trigger.href = url;
  trigger.download = "NORD-" + state.plan.destination + "-field-kit.txt";
  document.body.append(trigger);
  trigger.click();
  trigger.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function preparePrint() {
  const sections = report().map(([title, lines]) => {
    const section = node("section");
    const list = node("ul");
    list.append(...lines.map((line) => node("li", "", line)));
    section.append(node("h2", "", title), list);
    return section;
  });
  $("print-summary").replaceChildren(node("h1", "", "NORD｜北境户外装备规划器"), ...sections);
}

function initialize() {
  state = load();
  const plan = state.plan;
  initializeDestinations();
  const fields = {activity: "change", temperature: "input", wind: "input", surface: "change", budget: "input"};
  Object.entries(fields).forEach(([id, event]) => {
    const field = $(id);
    field.value = plan[id] ?? "";
    field.addEventListener(event, () => {
      if (id === "budget" && !field.validity.valid) return;
      plan[id] = id === "budget" ? nonnegative(field.value) :
        field.type === "range" ? field.valueAsNumber : field.value;
      save();
      update();
    });
  });
  $("budget").addEventListener("blur", () => {
    $("budget").value = plan.budget ?? "";
  });

  Object.entries(CATEGORIES).forEach(([key, label]) => {
    const option = node("option", "", label);
    option.value = key;
    $("gear-category").append(option);
  });
  CHECKLIST.forEach(([id, label]) => {
    const row = node("label");
    const check = node("input");
    check.type = "checkbox";
    check.id = "departure-" + id;
    check.checked = !!state.checks[id];
    check.addEventListener("change", () => {
      state.checks[id] = check.checked;
      save();
      renderDeparture();
    });
    row.append(check, node("span", "", label));
    $("checks").append(row);
  });

  document.querySelectorAll("[data-export]").forEach((button) => button.addEventListener("click", exportText));
  $("print").addEventListener("click", () => { preparePrint(); window.print(); });
  window.addEventListener("beforeprint", preparePrint);
  $("gear-search").addEventListener("input", renderGear);
  $("gear-filter").addEventListener("change", renderGear);
  $("add-gear").addEventListener("click", () => openGear());
  $("close-dialog").addEventListener("click", () => $("gear-dialog").close());
  $("gear-name").addEventListener("input", () => $("gear-name").setCustomValidity(""));
  $("gear-form").addEventListener("submit", submitGear);
  $("remove-gear").addEventListener("click", removeGear);
  $("pack-owned").addEventListener("click", packRecommended);
  $("undo").addEventListener("click", () => undoAction?.());
  $("dismiss-notification").addEventListener("click", closeNotification);
  $("gear-rows").addEventListener("change", (event) => {
    const toggle = event.target;
    const item = state.gear.find((entry) => entry.id === toggle.dataset.pack);
    if (!item) return;
    item.packed = toggle.checked;
    save();
    if ($("gear-filter").value === "packed") {
      renderGear();
      $("gear-filter").focus({preventScroll: true});
    } else {
      toggle.closest("tr").dataset.packed = String(item.packed);
    }
    renderStats(analyze(state.plan, state.gear));
  });
  [$("gear-rows"), $("gap-list")].forEach((area) => area.addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (button?.dataset.add) openGear(null, button.dataset.add);
    if (button?.dataset.edit) openGear(state.gear.find((item) => item.id === button.dataset.edit));
  }));
  renderGear();
  update();
}

document.addEventListener("DOMContentLoaded", initialize);
