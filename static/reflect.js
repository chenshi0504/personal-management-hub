"use strict";

const $ = (id) => document.getElementById(id);
const list = $("reflectList");
const form = $("reflectForm");
const periodInput = $("reflectPeriod");
const bodyInput = $("reflectBody");
const stateText = $("reflectState");

let entries = [];
let editingId = null;
let toastTimer = null;

function toast(message) {
  const box = $("reflectToast");
  box.textContent = message;
  box.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { box.hidden = true; }, 2200);
}

async function api(path, options) {
  const response = await fetch(path, options);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || String(response.status));
  return data;
}

function shortDate(iso) {
  if (!iso) return "";
  const [year, month, day] = iso.slice(0, 10).split("-");
  return `${year}.${month}.${day}`;
}

function render() {
  list.replaceChildren();
  if (!entries.length) {
    const empty = document.createElement("p");
    empty.className = "reflect-empty";
    empty.textContent = "还没有记录。每个阶段结束时写一条，攒起来就是自己的方法论。";
    list.append(empty);
    return;
  }
  for (const entry of entries) {
    const card = document.createElement("article");
    card.className = "reflect-card";

    const head = document.createElement("div");
    head.className = "reflect-card-head";
    const period = document.createElement("span");
    period.className = "reflect-period";
    period.textContent = entry.period;
    const date = document.createElement("span");
    date.className = "reflect-date";
    date.textContent = shortDate(entry.updated_at || entry.created_at);
    head.append(period, date);

    const body = document.createElement("p");
    body.className = "reflect-body";
    body.textContent = entry.body;

    const actions = document.createElement("div");
    actions.className = "reflect-actions";
    const edit = document.createElement("button");
    edit.type = "button";
    edit.textContent = "编辑";
    edit.addEventListener("click", () => openForm(entry));
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "is-danger";
    remove.textContent = "删除";
    remove.addEventListener("click", () => removeEntry(entry));
    actions.append(edit, remove);

    card.append(head, body, actions);
    list.append(card);
  }
}

function openForm(entry) {
  editingId = entry ? entry.id : null;
  periodInput.value = entry ? entry.period : "";
  bodyInput.value = entry ? entry.body : "";
  stateText.textContent = entry ? `正在编辑「${entry.period}」` : "写完点保存";
  form.hidden = false;
  form.scrollIntoView({ behavior: "smooth", block: "center" });
  (entry ? bodyInput : periodInput).focus();
}

function closeForm() {
  editingId = null;
  form.hidden = true;
  periodInput.value = "";
  bodyInput.value = "";
  stateText.textContent = "";
}

async function save() {
  const period = periodInput.value.trim();
  const body = bodyInput.value.trim();
  if (!period) { stateText.textContent = "先写个阶段名"; periodInput.focus(); return; }
  if (!body) { stateText.textContent = "正文还空着"; bodyInput.focus(); return; }
  stateText.textContent = "保存中…";
  try {
    if (editingId) {
      await api(`/api/reflections/${editingId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ period, body }),
      });
      toast("已更新");
    } else {
      await api("/api/reflections", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ period, body }),
      });
      toast("已记下");
    }
    closeForm();
    await load();
  } catch (error) {
    stateText.textContent = `没保存：${error.message}`;
  }
}

async function removeEntry(entry) {
  if (!window.confirm(`删除「${entry.period}」这条记录？`)) return;
  try {
    await api(`/api/reflections/${entry.id}`, { method: "DELETE" });
    toast("已删除");
    await load();
  } catch (error) {
    toast(`删除失败：${error.message}`);
  }
}

async function load() {
  try {
    const data = await api("/api/reflections");
    entries = data.entries || [];
    render();
  } catch (error) {
    list.replaceChildren();
    const failed = document.createElement("p");
    failed.className = "reflect-empty";
    failed.textContent = `读取失败：${error.message}`;
    list.append(failed);
  }
}

$("reflectAdd").addEventListener("click", () => openForm(null));
$("reflectCancel").addEventListener("click", closeForm);
$("reflectSave").addEventListener("click", save);
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !form.hidden) closeForm();
});
bodyInput.addEventListener("keydown", (event) => {
  if ((event.metaKey || event.ctrlKey) && event.key === "Enter") save();
});

load();
