"use strict";

const $ = (id) => document.getElementById(id);

let state = {
  weekStart: null,
  days: [],
  groups: [],
  schedules: [],
  folded: new Set(),
  pick: null,
};

let toastTimer = null;

function node(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function toast(message) {
  const box = $("boardToast");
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

function postJson(path, body, method = "POST") {
  return api(path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

function todayValue() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

/* ---------- 渲染 ---------- */

function renderHead() {
  const row = node("div", "board-row-head");
  row.append(node("div", "", "项目"));
  for (const day of state.days) {
    const cell = node("div", "head-day" + (day.today ? " is-today" : ""));
    cell.append(node("div", "", `${Number(day.date.slice(5, 7))}/${day.day}`));
    cell.append(node("div", "", day.weekday));
    row.append(cell);
  }
  return row;
}

function scheduleOf(projectId, day) {
  return state.schedules.filter((item) => item.project_id === projectId && item.day === day);
}

function slotElement(slot) {
  const wrap = node("div", "slot" + (slot.done ? " is-done" : ""));
  wrap.dataset.slot = String(slot.id);
  wrap.style.setProperty("--slot-color", slot.color);
  wrap.title = `${slot.task_title} · ${slot.title}`;
  const main = node("div", "slot-main");

  const check = node("button", "slot-check");
  check.type = "button";
  check.setAttribute("aria-label", "标记完成");
  check.addEventListener("click", async (event) => {
    event.stopPropagation();
    try {
      await postJson(`/api/board/schedule/${slot.id}`, { done: !slot.done }, "PATCH");
      await load();
      toast(slot.done ? "已取消完成" : "已完成");
    } catch (error) {
      toast(`操作失败：${error.message}`);
    }
  });

  const taskName = node("span", "slot-task", slot.task_title || "");
  const name = node("span", "slot-name", slot.title || slot.task_title);

  const del = node("button", "slot-del", "×");
  del.type = "button";
  del.title = "从这天移除";
  del.addEventListener("click", async (event) => {
    event.stopPropagation();
    try {
      await api(`/api/board/schedule/${slot.id}`, { method: "DELETE" });
      await load();
      toast("已移除");
    } catch (error) {
      toast(`移除失败：${error.message}`);
    }
  });

  const link = node("button", "slot-link-btn", "→");
  link.type = "button";
  link.title = "连接到同一任务的下一步";
  link.setAttribute("aria-label", "连接后续事项");
  link.addEventListener("click", (event) => {
    event.stopPropagation();
    openLinkPicker(slot);
  });

  main.append(check, name, link, del);
  if (slot.task_title && slot.title && slot.task_title !== slot.title) wrap.append(taskName);
  wrap.append(main);

  return wrap;
}

function openLinkPicker(slot) {
  state.pick = { linkFrom: slot };
  $("pickBack").hidden = true;
  $("pickTitle").textContent = `连接「${slot.title || slot.task_title}」的下一步`;
  const body = $("pickBody");
  body.replaceChildren();
  const candidates = state.schedules.filter(
    (item) => item.task_id === slot.task_id && item.id !== slot.id,
  );
  if (slot.link_slot) {
    const clear = node("button", "pick-option");
    clear.type = "button";
    clear.append(node("i", "pick-dot"), node("span", "", "断开连接"));
    clear.addEventListener("click", () => saveLink(slot.id, 0));
    body.append(clear);
  }
  if (!candidates.length) {
    body.append(node("p", "pick-empty", "同一任务下还没有其他已排事项。先在别的日子加一条再连。"));
  } else {
    for (const item of candidates) {
      const option = node("button", "pick-option");
      option.type = "button";
      const dot = node("i", "pick-dot");
      dot.style.setProperty("--pick-color", item.color);
      option.append(dot, node("span", "", `${item.title || item.task_title} · ${Number(item.day.slice(5, 7))}/${Number(item.day.slice(-2))}`));
      option.addEventListener("click", () => saveLink(slot.id, item.id));
      body.append(option);
    }
  }
  $("pickBackdrop").hidden = false;
  $("pickSheet").hidden = false;
}

async function saveLink(slotId, targetId) {
  try {
    await postJson(`/api/board/schedule/${slotId}`, { link_slot: targetId }, "PATCH");
    closePicker();
    await load(state.weekStart);
    toast(targetId ? "已连接" : "已断开");
  } catch (error) {
    toast(`连接失败：${error.message}`);
  }
}

function projectRow(project, color) {
  const row = node("div", "proj-row" + (state.folded.has(project.id) ? " is-folded" : ""));
  row.dataset.project = String(project.id);

  const cell = node("div", "proj-cell");
  cell.style.setProperty("--cat-color", color);
  const fold = node("button", "proj-fold", "▾");
  fold.type = "button";
  fold.setAttribute("aria-label", "展开或收起项目");
  fold.addEventListener("click", () => {
    if (state.folded.has(project.id)) state.folded.delete(project.id);
    else state.folded.add(project.id);
    render();
  });
  const name = node("button", "proj-name", project.title);
  name.type = "button";
  name.title = "展开或收起";
  name.addEventListener("click", () => {
    if (state.folded.has(project.id)) state.folded.delete(project.id);
    else state.folded.add(project.id);
    render();
  });
  cell.append(fold);
  if (project.pinned) cell.append(node("span", "proj-pin", "●"));
  cell.append(name);
  row.append(cell);

  for (const day of state.days) {
    const cellDay = node("div", "day-cell" + (day.today ? " is-today" : ""));
    for (const slot of scheduleOf(project.id, day.date)) cellDay.append(slotElement(slot));
    const add = node("button", "cell-add", "＋");
    add.type = "button";
    add.title = "在这天安排事项";
    add.addEventListener("click", (event) => {
      event.stopPropagation();
      openPicker(project, day.date, color);
    });
    cellDay.append(add);
    cellDay.addEventListener("click", (event) => {
      if (event.target.closest(".slot, .cell-add")) return;
      openPicker(project, day.date, color);
    });
    row.append(cellDay);
  }
  return row;
}

const SVG_NS = "http://www.w3.org/2000/svg";

function ensureLinksLayer(grid) {
  let svg = grid.querySelector(".board-links");
  if (!svg) {
    svg = document.createElementNS(SVG_NS, "svg");
    svg.classList.add("board-links");
    svg.innerHTML = '<defs><marker id="boardArrow" viewBox="0 0 8 8" refX="7.2" refY="4" markerWidth="4.6" markerHeight="4.6" orient="auto-start-reverse"><path d="M0.6,0.6 L7.4,4 L0.6,7.4 z" fill="context-stroke"/></marker></defs>';
    grid.append(svg);
  }
  return svg;
}

// 按 Visio 那样画曲线箭头：从上游事项右侧出发，落到下游事项左侧
function renderLinks() {
  const grid = $("boardGrid");
  if (!grid) return;
  const svg = ensureLinksLayer(grid);
  svg.setAttribute("width", grid.offsetWidth);
  svg.setAttribute("height", grid.offsetHeight);
  svg.querySelectorAll("path.link").forEach((item) => item.remove());
  const base = grid.getBoundingClientRect();
  for (const slot of state.schedules) {
    if (!slot.link_slot) continue;
    const from = grid.querySelector(`.slot[data-slot="${slot.id}"]`);
    const to = grid.querySelector(`.slot[data-slot="${slot.link_slot}"]`);
    if (!from || !to) continue;
    const a = from.getBoundingClientRect();
    const b = to.getBoundingClientRect();
    const sameColumn = Math.abs((a.left + a.width / 2) - (b.left + b.width / 2)) < 6;
    let d;
    if (sameColumn) {
      // 同一列上下相邻：从底部中点直连到顶部中点，短促的竖向箭
      const x = a.left + a.width / 2 - base.left;
      const y1 = a.bottom - base.top;
      const y2 = b.top - base.top - 2;
      const mid = Math.max(6, (y2 - y1) * 0.5);
      d = `M${x},${y1} C${x},${y1 + mid} ${x},${y2 - mid} ${x},${y2}`;
    } else {
      // 跨列：右侧中点 → 左侧中点
      const x1 = a.right - base.left;
      const y1 = a.top - base.top + a.height / 2;
      const x2 = b.left - base.left;
      const y2 = b.top - base.top + b.height / 2;
      const forward = x2 >= x1;
      const bend = Math.max(24, Math.abs(x2 - x1) * 0.34);
      const c1 = forward ? x1 + bend : x1 + 30;
      const c2 = forward ? x2 - bend : x2 - 30;
      d = `M${x1},${y1} C${c1},${y1} ${c2},${y2} ${x2},${y2}`;
    }
    const path = document.createElementNS(SVG_NS, "path");
    path.setAttribute("d", d);
    path.setAttribute("class", "link");
    path.setAttribute("stroke", slot.color);
    path.setAttribute("stroke-width", "1.15");
    path.setAttribute("stroke-dasharray", slot.done ? "4 3" : "");
    path.setAttribute("fill", "none");
    path.setAttribute("opacity", slot.done ? "0.5" : "0.85");
    path.setAttribute("marker-end", "url(#boardArrow)");
    svg.append(path);
  }
}

function render() {
  const grid = $("boardGrid");
  grid.replaceChildren();
  if (!state.groups.length) {
    grid.append(node("p", "board-empty", "项目计划里还没有项目。先到「项目计划」建项目，再回来排程。"));
    return;
  }
  grid.append(renderHead());
  for (const group of state.groups) {
    const wrap = node("div", "cat-group");
    const band = node("div", "cat-band");
    band.style.setProperty("--cat-color", group.color);
    band.title = group.name;
    wrap.append(band);
    const rows = node("div", "cat-rows");
    for (const project of group.projects) rows.append(projectRow(project, group.color));
    wrap.append(rows);
    grid.append(wrap);
  }
  requestAnimationFrame(renderLinks);
}

/* ---------- 选择事项 ---------- */

function closePicker() {
  state.pick = null;
  $("pickSheet").hidden = true;
  $("pickBackdrop").hidden = true;
}

function openPicker(project, day, color) {
  state.pick = { project, day, color };
  showTaskStep();
}

// 第一步：选任务
function showTaskStep() {
  const pick = state.pick;
  if (!pick) return;
  $("pickBack").hidden = true;
  $("pickTitle").textContent = `${pick.project.title} · ${Number(pick.day.slice(5, 7))} 月 ${Number(pick.day.slice(-2))} 日`;
  const body = $("pickBody");
  body.replaceChildren();

  if (!pick.project.tasks.length) {
    body.append(node("p", "pick-empty", "这个项目还没有任务，先去项目计划里加一条。"));
  } else {
    for (const task of pick.project.tasks) {
      const pending = task.items.filter((item) => !item.done);
      const option = node("button", "pick-option is-task");
      option.type = "button";
      const dot = node("i", "pick-dot");
      dot.style.setProperty("--pick-color", pick.color || "#8fd694");
      option.append(dot, node("span", "", task.title));
      const countText = task.items.length
        ? `${pending.length}/${task.items.length} 未完成`
        : (task.done ? "已完成" : "无事项");
      option.append(node("span", "pick-count", countText));
      option.addEventListener("click", () => showItemStep(task));
      body.append(option);
    }
  }
  $("pickBackdrop").hidden = false;
  $("pickSheet").hidden = false;
}

// 第二步：选该任务下未完成的事项
function showItemStep(task) {
  const pick = state.pick;
  if (!pick) return;
  $("pickBack").hidden = false;
  $("pickTitle").textContent = task.title;
  const body = $("pickBody");
  body.replaceChildren();

  const placed = new Set(
    state.schedules
      .filter((item) => item.project_id === pick.project.id && item.day === pick.day)
      .map((item) => `${item.task_id}-${item.item_id}`),
  );

  const pending = task.items.filter((item) => !item.done);
  if (!task.items.length) {
    // 任务没有子事项，就排任务本身；已完成的任务不给排
    if (task.done) body.append(node("p", "pick-empty", "这个任务已完成，不用再排。"));
    else if (!placed.has(`${task.id}-0`)) {
      const option = node("button", "pick-option");
      option.type = "button";
      const dot = node("i", "pick-dot");
      dot.style.setProperty("--pick-color", pick.color || "#8fd694");
      option.append(dot, node("span", "", `整个任务：${task.title}`));
      option.addEventListener("click", () => place(task.id, 0));
      body.append(option);
    } else {
      body.append(node("p", "pick-empty", "这个任务今天已经排过了。"));
    }
    return;
  }

  let shown = 0;
  for (const item of pending) {
    if (placed.has(`${task.id}-${item.id}`)) continue;
    const option = node("button", "pick-option");
    option.type = "button";
    const dot = node("i", "pick-dot");
    dot.style.setProperty("--pick-color", pick.color || "#8fd694");
    option.append(dot, node("span", "", item.title));
    option.addEventListener("click", () => place(task.id, item.id));
    body.append(option);
    shown += 1;
  }
  if (!shown) body.append(node("p", "pick-empty", "这个任务里没有可排的未完成事项。"));
}

async function place(taskId, itemId) {
  if (!state.pick) return;
  try {
    await postJson("/api/board/schedule", { task_id: taskId, item_id: itemId, day: state.pick.day });
    const day = state.pick.day;
    closePicker();
    await load();
    toast(`已排到 ${Number(day.slice(5, 7))} 月 ${Number(day.slice(-2))} 日`);
  } catch (error) {
    toast(`添加失败：${error.message}`);
  }
}

/* ---------- 读取与切换 ---------- */

async function load(week) {
  try {
    const query = week ? `?week=${week}` : "";
    const data = await api(`/api/board${query}`);
    state.weekStart = data.week_start;
    state.days = data.days;
    state.groups = data.groups;
    state.schedules = data.schedules;
    const first = data.days[0];
    const last = data.days[6];
    $("weekLabel").textContent = `${Number(first.date.slice(5, 7))} 月 ${first.day} 日 – ${Number(last.date.slice(5, 7))} 月 ${last.day} 日`;
    render();
  } catch (error) {
    $("boardGrid").replaceChildren(node("p", "board-empty", `读取失败：${error.message}`));
  }
}

function shiftWeek(delta) {
  const base = new Date(`${state.weekStart}T00:00:00`);
  base.setDate(base.getDate() + delta * 7);
  load(`${base.getFullYear()}-${String(base.getMonth() + 1).padStart(2, "0")}-${String(base.getDate()).padStart(2, "0")}`);
}

$("prevWeek").addEventListener("click", () => shiftWeek(-1));
$("nextWeek").addEventListener("click", () => shiftWeek(1));
$("todayBtn").addEventListener("click", () => load(null));
$("boardSync").addEventListener("click", async () => {
  await load(null);
  toast("已同步项目计划");
});
$("pickBack").addEventListener("click", () => showTaskStep());
window.addEventListener("resize", () => requestAnimationFrame(renderLinks));
$("pickClose").addEventListener("click", closePicker);
$("pickBackdrop").addEventListener("click", closePicker);
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") closePicker();
});

load(null);
