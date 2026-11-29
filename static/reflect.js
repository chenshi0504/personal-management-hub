"use strict";

const $ = (id) => document.getElementById(id);
const monthInput = $("reflectMonth");
const themeInput = $("reflectTheme");
const themeState = $("themeState");
const itemsBox = $("reflectItems");
const toastBox = $("reflectToast");

let month = "";
let theme = "";
let items = [];
let toastTimer = null;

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
  themeState.textContent = theme ? "离开输入框自动保存" : "离开输入框自动保存";
  autoGrow(themeInput);
}

function partRow(item, key, label) {
  const row = document.createElement("div");
  row.className = "reflect-part";
  const tag = document.createElement("span");
  tag.className = "reflect-part-tag";
  tag.textContent = label;
  const area = document.createElement("textarea");
  area.value = item[key] || "";
  area.rows = 2;
  area.maxLength = 4000;
  area.placeholder = label === "调查" ? "看到了什么、数据是什么" : label === "分析" ? "为什么会这样" : "接下来具体做什么";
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
  row.append(tag, area);
  return row;
}

function itemCard(item, index) {
  const card = document.createElement("article");
  card.className = "reflect-item";

  const head = document.createElement("div");
  head.className = "reflect-item-head";
  const badge = document.createElement("span");
  badge.className = "reflect-index";
  badge.textContent = String(index + 1);
  const title = document.createElement("input");
  title.className = "reflect-item-title";
  title.value = item.title;
  title.maxLength = 60;
  title.placeholder = "子命题";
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
  del.textContent = "删除";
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
  head.append(badge, title, del);

  const parts = document.createElement("div");
  parts.className = "reflect-parts";
  parts.append(
    partRow(item, "probe", "调查"),
    partRow(item, "analysis", "分析"),
    partRow(item, "action", "行动"),
  );

  card.append(head, parts);
  return card;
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
themeInput.addEventListener("blur", async () => {
  const value = themeInput.value.trim();
  if (value === theme) return;
  try {
    await patchJson("/api/reflect/theme", { month, theme: value });
    theme = value;
    themeState.textContent = "总命题已保存";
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
