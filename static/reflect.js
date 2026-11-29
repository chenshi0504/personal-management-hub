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

function partCell(item, key, label) {
  const area = document.createElement("textarea");
  area.className = "reflect-cell";
  area.value = item[key] || "";
  area.rows = 2;
  area.maxLength = 4000;
  area.placeholder = label === "调查" ? "看到了什么、数据是什么"
    : label === "分析" ? "为什么会这样" : "接下来具体做什么";
  area.setAttribute("aria-label", label);
  autoGrow(area);
  area.addEventListener("input", () => autoGrow(area));
  area.addEventListener("blur", async () => {
    const value = area.value.trim();
    if (value === (item[key] || "")) return;
    try {
      const saved = await patchJson(`/api/reflect/items/${item.id}`, { [key]: value });
      item[key] = saved[key];
      toast("已保存");
    } catch (error) {
      toast(`没保存：${error.message}`);
    }
  });
  return area;
}

function itemCard(item, index) {
  const row = document.createElement("article");
  row.className = "reflect-row";

  const titleBox = document.createElement("div");
  titleBox.className = "reflect-row-title";
  const badge = document.createElement("span");
  badge.className = "reflect-index";
  badge.textContent = String(index + 1);
  const title = document.createElement("textarea");
  title.className = "reflect-item-title";
  title.value = item.title;
  title.maxLength = 60;
  title.rows = 2;
  title.placeholder = "子命题";
  autoGrow(title);
  title.addEventListener("input", () => autoGrow(title));
  title.addEventListener("blur", async () => {
    const value = title.value.trim();
    if (!value || value === item.title) return;
    try {
      const saved = await patchJson(`/api/reflect/items/${item.id}`, { title: value });
      item.title = saved.title;
      toast("已保存");
    } catch (error) {
      toast(`没保存：${error.message}`);
    }
  });
  const del = document.createElement("button");
  del.className = "reflect-item-del";
  del.type = "button";
  del.textContent = "×";
  del.title = "删除子命题";
  del.addEventListener("click", async () => {
    if (!window.confirm(`删除「${item.title}」？`)) return;
    try {
      await api(`/api/reflect/items/${item.id}`, { method: "DELETE" });
      await load();
      toast("已删除");
    } catch (error) {
      toast(`删除失败：${error.message}`);
    }
  });
  titleBox.append(badge, title, del);

  row.append(
    titleBox,
    partCell(item, "probe", "调查"),
    partCell(item, "analysis", "分析"),
    partCell(item, "action", "行动"),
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

month = defaultMonth();
load();
