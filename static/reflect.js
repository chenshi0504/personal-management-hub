"use strict";

const $ = (id) => document.getElementById(id);
const monthInput = $("reflectMonth");
const themeInput = $("reflectTheme");
const themeState = $("themeState");
const themeView = $("themeView");
const themeEdit = $("themeEdit");
const themeSave = $("themeSave");
const themeCancel = $("themeCancel");
const itemsBox = $("reflectItems");
const toastBox = $("reflectToast");

let month = "";
let theme = "";
let items = [];
let toastTimer = null;
let editingTheme = false;

function toast(message) {
  toastBox.textContent = message;
  toastBox.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toastBox.hidden = true; }, 2000);
}

async function api(path, options) {
  const response = await fetch(path, options);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || String(response.status));
  return data;
}

function patchJson(path, body) {
  return api(path, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

// 默认月份：月底（26 号以后）先看下个月，其余看当月
function defaultMonth() {
  const now = new Date();
  const year = now.getFullYear();
  const monthIndex = now.getMonth();
  if (now.getDate() >= 26) {
    const next = new Date(year, monthIndex + 1, 1);
    return `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, "0")}`;
  }
  return `${year}-${String(monthIndex + 1).padStart(2, "0")}`;
}

function autoGrow(area) {
  area.style.height = "auto";
  area.style.height = `${Math.max(area.scrollHeight, 38)}px`;
}

function renderTheme() {
  themeInput.value = theme;
  themeInput.hidden = !editingTheme;
  themeView.hidden = editingTheme;
  themeEdit.hidden = editingTheme;
  themeSave.hidden = !editingTheme;
  themeCancel.hidden = !editingTheme;
  themeView.textContent = theme || "点「修改」写下这个月的总命题。";
  themeView.classList.toggle("is-empty", !theme);
  themeState.textContent = editingTheme ? "改完点保存" : "";
  if (editingTheme) {
    autoGrow(themeInput);
    themeInput.focus();
  }
}

const FIELD_LABELS = { title: "子命题", probe: "调查", analysis: "分析", action: "行动" };

// 行内只露第一行，完整内容点开看
function firstLine(text) {
  const value = String(text || "").trim();
  if (!value) return "";
  return value.split("\n")[0];
}

function fieldCell(item, key, label) {
  const box = document.createElement("div");
  box.className = "reflect-cell-box";

  const view = document.createElement("button");
  view.type = "button";
  view.className = "reflect-cell-view";
  const line = firstLine(item[key]);
  view.textContent = line || "—";
  if (!line) view.classList.add("is-empty");
  view.title = "点击编辑";
  view.addEventListener("click", () => openField(item, key));
  box.append(view);

  const expand = document.createElement("button");
  expand.type = "button";
  expand.className = "reflect-cell-expand";
  expand.textContent = "⤢";
  expand.title = `展开编辑${label}`;
  expand.setAttribute("aria-label", `展开编辑${label}`);
  expand.addEventListener("click", () => openField(item, key));
  box.append(expand);

  return box;
}

function itemCard(item, index) {
  const row = document.createElement("article");
  row.className = "reflect-row";

  const titleBox = document.createElement("div");
  titleBox.className = "reflect-row-title";
  const badge = document.createElement("span");
  badge.className = "reflect-index";
  badge.textContent = String(index + 1);
  titleBox.append(badge, fieldCell(item, "title", "子命题"));

  const del = document.createElement("button");
  del.className = "reflect-row-del";
  del.type = "button";
  del.textContent = "×";
  del.title = "删除这条子命题";
  del.setAttribute("aria-label", "删除这条子命题");
  del.addEventListener("click", async (event) => {
    event.stopPropagation();
    if (!window.confirm(`删除「${item.title}」？`)) return;
    try {
      await api(`/api/reflect/items/${item.id}`, { method: "DELETE" });
      await load();
      toast("已删除");
    } catch (error) {
      toast(`删除失败：${error.message}`);
    }
  });

  row.append(
    titleBox,
    fieldCell(item, "probe", "调查"),
    fieldCell(item, "analysis", "分析"),
    fieldCell(item, "action", "行动"),
    del,
  );
  return row;
}

function renderItems() {
  itemsBox.replaceChildren();
  if (!items.length) {
    const empty = document.createElement("p");
    empty.className = "reflect-empty";
    empty.textContent = "这个月还没有子命题。点下面的按钮加一条。";
    itemsBox.append(empty);
    return;
  }
  items.forEach((item, index) => itemsBox.append(itemCard(item, index)));
}

let modalItem = null;
let modalKey = "probe";

function openField(item, key) {
  modalItem = item;
  modalKey = key;
  const isTitle = key === "title";
  $("modalHeading").textContent = `编辑「${FIELD_LABELS[key]}」`;
  $("modalTitle").hidden = !isTitle;
  $("modalBody").hidden = isTitle;
  $("modalPdf").hidden = isTitle;
  $("modalTitle").value = isTitle ? item.title : "";
  $("modalText").value = isTitle ? "" : (item[key] || "");
  $("modalState").textContent = "";
  $("reflectModal").hidden = false;
  (isTitle ? $("modalTitle") : $("modalText")).focus();
}

function closeModal() {
  modalItem = null;
  $("reflectModal").hidden = true;
  $("modalFile").value = "";
}

async function saveModal() {
  if (!modalItem) return;
  const body = modalKey === "title"
    ? { title: $("modalTitle").value.trim() || modalItem.title }
    : { [modalKey]: $("modalText").value.trim() };
  $("modalState").textContent = "保存中…";
  try {
    await patchJson(`/api/reflect/items/${modalItem.id}`, body);
    closeModal();
    await load();
    toast("已保存");
  } catch (error) {
    $("modalState").textContent = `没保存：${error.message}`;
  }
}

async function deleteModal() {
  if (!modalItem) return;
  if (!window.confirm(`删除「${modalItem.title}」？`)) return;
  try {
    await api(`/api/reflect/items/${modalItem.id}`, { method: "DELETE" });
    closeModal();
    await load();
    toast("已删除");
  } catch (error) {
    $("modalState").textContent = `删除失败：${error.message}`;
  }
}

async function importPdf(file) {
  if (!file || !modalItem) return;
  $("modalState").textContent = `正在读 ${file.name}…`;
  const form = new FormData();
  form.append("file", file);
  try {
    const response = await fetch("/api/parse-pdf", { method: "POST", body: form });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || String(response.status));
    const current = $("modalText").value.trim();
    $("modalText").value = current ? `${current}\n${data.text}` : data.text;
    $("modalState").textContent = `已读入 ${data.pages} 页文本`;
  } catch (error) {
    $("modalState").textContent = `导入失败：${error.message}`;
  } finally {
    $("modalFile").value = "";
  }
}

async function load() {
  monthInput.value = month;
  try {
    const data = await api(`/api/reflect?month=${month}`);
    theme = data.theme || "";
    items = data.items || [];
    editingTheme = false;
    renderTheme();
    renderItems();
  } catch (error) {
    itemsBox.replaceChildren();
    const failed = document.createElement("p");
    failed.className = "reflect-empty";
    failed.textContent = `读取失败：${error.message}`;
    itemsBox.append(failed);
  }
}

function shiftMonth(delta) {
  const [year, index] = month.split("-").map(Number);
  const date = new Date(year, index - 1 + delta, 1);
  month = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
  load();
}

themeInput.addEventListener("input", () => autoGrow(themeInput));

themeEdit.addEventListener("click", () => {
  editingTheme = true;
  renderTheme();
});
themeCancel.addEventListener("click", () => {
  editingTheme = false;
  themeInput.value = theme;
  renderTheme();
});
themeSave.addEventListener("click", async () => {
  const value = themeInput.value.trim();
  themeState.textContent = "保存中…";
  try {
    await patchJson("/api/reflect/theme", { month, theme: value });
    theme = value;
    editingTheme = false;
    renderTheme();
    toast("总命题已保存");
  } catch (error) {
    themeState.textContent = `没保存：${error.message}`;
  }
});

monthInput.addEventListener("change", () => {
  const value = monthInput.value;
  if (!/^\d{4}-\d{2}$/.test(value)) return;
  month = value;
  load();
});
$("prevMonth").addEventListener("click", () => shiftMonth(-1));
$("nextMonth").addEventListener("click", () => shiftMonth(1));

$("reflectAdd").addEventListener("click", async () => {
  try {
    await api("/api/reflect/items", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ month, title: `子命题 ${items.length + 1}` }),
    });
    await load();
    const cards = itemsBox.querySelectorAll(".reflect-item-title");
    if (cards.length) cards[cards.length - 1].focus();
    toast("已添加");
  } catch (error) {
    toast(`添加失败：${error.message}`);
  }
});

$("modalClose").addEventListener("click", closeModal);
$("modalCancel").addEventListener("click", closeModal);
$("modalSave").addEventListener("click", saveModal);
$("modalDelete").addEventListener("click", deleteModal);
$("modalPdf").addEventListener("click", () => $("modalFile").click());
$("modalFile").addEventListener("change", () => importPdf($("modalFile").files[0]));
$("reflectModal").addEventListener("click", (event) => {
  if (event.target === $("reflectModal")) closeModal();
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !$("reflectModal").hidden) closeModal();
  if ((event.metaKey || event.ctrlKey) && event.key === "Enter" && !$("reflectModal").hidden) saveModal();
});

month = defaultMonth();
load();
