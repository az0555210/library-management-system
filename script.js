const API_BASE = "http://localhost:3000";
const $ = (sel) => document.querySelector(sel);
const viewEl = $("#view");

const state = {
  books: [],
  members: [],
  loaded: false,
  error: "",
  search: "",
  searchField: "all",
  borrowFilter: "all",
};

/* ---------- API ---------- */

async function request(path, options = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 12000);
  try {
    const res = await fetch(`${API_BASE}/${path}`, {
      headers: { "Content-Type": "application/json" },
      signal: ctrl.signal,
      ...options,
    });
    if (!res.ok) throw new Error(`The request for "${path}" failed (${res.status})`);
    return await res.json();
  } catch (err) {
    if (err.name === "AbortError") throw new Error(`The request for "${path}" timed out`);
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

const api = {
  list: (r) => request(r),
  create: (r, data) => request(r, { method: "POST", body: JSON.stringify(data) }),
  update: (r, id, data) => request(`${r}/${id}`, { method: "PUT", body: JSON.stringify(data) }),
  remove: (r, id) => request(`${r}/${id}`, { method: "DELETE" }),
};

/* ---------- Helpers ---------- */

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, val] of Object.entries(props)) {
    if (key === "class") node.className = val;
    else if (key === "text") node.textContent = val;
    else if (key.startsWith("on")) node.addEventListener(key.slice(2), val);
    else if (val !== false && val != null) node.setAttribute(key, val === true ? "" : val);
  }
  node.append(...children.filter((c) => c != null));
  return node;
}

const pad = (n) => String(n).padStart(2, "0");
const toISO = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const todayISO = () => toISO(new Date());
function addDays(n) {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return toISO(d);
}
function fmtDate(iso) {
  if (!iso) return "-";
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

const isBorrowed = (b) => Boolean(b.borrowedBy);
const isOverdue = (b) => isBorrowed(b) && Boolean(b.dueDate) && b.dueDate < todayISO();
const findMember = (id) => state.members.find((m) => String(m.id) === String(id));
const memberName = (id) => (findMember(id) ? findMember(id).name : "Unknown member");
const byId = (a, b) => Number(a.id) - Number(b.id);

const ICONS = {
  books: '<path d="M4 5a2 2 0 0 1 2-2h12v16H6a2 2 0 0 0-2 2z"/><path d="M4 21a2 2 0 0 1 2-2h12"/>',
  members: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><circle cx="17.5" cy="9" r="2.5"/><path d="M17 14.5a5 5 0 0 1 4.5 5"/>',
  borrow: '<path d="M4 8h14l-3-3M20 16H6l3 3"/>',
  alert: '<path d="M12 3L22 20H2z"/><path d="M12 10v5M12 17.5v.5"/>',
  inbox: '<path d="M3 13l3-8h12l3 8v6H3z"/><path d="M3 13h5l1 2h6l1-2h5"/>',
};

// Icons are fixed strings defined above, never user input.
function icon(name, size = 20) {
  const span = el("span", { class: "ico", "aria-hidden": "true" });
  span.innerHTML = `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICONS[name]}</svg>`;
  return span;
}

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

function cover(title) {
  const t = String(title || "?");
  let hue = 0;
  for (const ch of t) hue = (hue * 31 + ch.charCodeAt(0)) % 360;
  return el("span", { class: "cover", style: `background:hsl(${hue} 48% 40%)`, "aria-hidden": "true", text: t.trim()[0].toUpperCase() });
}

function dueNote(b) {
  if (!b.dueDate) return "";
  const [y, m, d] = b.dueDate.split("-").map(Number);
  const start = new Date(); start.setHours(0, 0, 0, 0);
  const diff = Math.round((new Date(y, m - 1, d) - start) / 86400000);
  if (diff < 0) return `${-diff} day${diff === -1 ? "" : "s"} overdue`;
  if (diff === 0) return "Due today";
  return `Due in ${diff} day${diff === 1 ? "" : "s"}`;
}

function dueCell(b) {
  return el("div", {}, fmtDate(b.dueDate), el("div", { class: `due-note${isOverdue(b) ? " late" : ""}`, text: dueNote(b) }));
}

function avatar(name) {
  const parts = String(name || "?").trim().split(/\s+/);
  const initials = (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
  return el("span", { class: "avatar", "aria-hidden": "true", text: initials });
}

let toastTimer;
function showToast(message, type = "ok") {
  const t = $("#toast");
  t.textContent = message;
  t.className = `toast ${type === "error" ? "error" : ""}`;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), 3500);
}

function makeButton(label, cls, onClick) {
  return el("button", { type: "button", class: `btn-small ${cls}`, onclick: onClick, text: label });
}

function pageHead(title, subtitle, action) {
  return el("div", { class: "page-head" }, el("div", {}, el("h1", { text: title }), el("p", { text: subtitle })), action);
}

function badge(book) {
  if (isOverdue(book)) return el("span", { class: "badge badge-overdue", text: "Overdue" });
  if (isBorrowed(book)) return el("span", { class: "badge badge-borrowed", text: "Borrowed" });
  return el("span", { class: "badge badge-available", text: "Available" });
}

function table(columns, rows, emptyText) {
  if (!rows.length) return el("div", { class: "table-wrap" }, el("div", { class: "empty" }, icon("inbox", 32), el("p", { text: emptyText })));
  const head = el("tr", {}, ...columns.map((c) => el("th", { scope: "col", text: c.label })));
  const body = rows.map((row) =>
    el("tr", {}, ...columns.map((c) => {
      const content = c.render(row);
      return el("td", { "data-label": c.label, class: c.cell || "" }, content);
    }))
  );
  return el("div", { class: "table-wrap" }, el("table", {}, el("thead", {}, head), el("tbody", {}, ...body)));
}

/* ---------- Dialog form ---------- */

const dialog = $("#formDialog");
const dForm = $("#dialogForm");

function openForm({ title, fields, values = {}, submitLabel = "Save", onSubmit }) {
  $("#dialogTitle").textContent = title;
  $("#dialogSubmit").textContent = submitLabel;
  $("#categoryList").replaceChildren(
    ...[...new Set(state.books.map((b) => b.category).filter(Boolean))].map((c) => el("option", { value: c }))
  );

  $("#dialogFields").replaceChildren(
    ...fields.map((f) => {
      const id = `f_${f.name}`;
      const input = el("input", { id, name: f.name, type: f.type || "text", required: f.required !== false, maxlength: 80, list: f.list });
      input.value = values[f.name] || "";
      return el("div", { class: "field" }, el("label", { for: id, text: f.label }), input);
    })
  );

  dForm.onsubmit = async (e) => {
    e.preventDefault();
    if (!dForm.checkValidity()) {
      dForm.reportValidity();
      return;
    }
    const data = {};
    new FormData(dForm).forEach((v, k) => (data[k] = String(v).trim()));
    const btn = $("#dialogSubmit");
    btn.disabled = true;
    try {
      await onSubmit(data);
      dialog.close();
    } catch {
      showToast("Something went wrong. Please try again.", "error");
    } finally {
      btn.disabled = false;
    }
  };
  dialog.showModal();
  const first = dForm.querySelector("input");
  if (first) first.focus();
}

$("#dialogCancel").addEventListener("click", () => dialog.close());
dialog.addEventListener("click", (e) => { if (e.target === dialog) dialog.close(); });

/* ---------- Dashboard ---------- */

function dashboardView() {
  const total = state.books.length;
  const borrowed = state.books.filter(isBorrowed);
  const overdue = state.books.filter(isOverdue);
  const onTime = borrowed.length - overdue.length;
  const available = total - borrowed.length;

  const stat = (num, label, cls, ico) =>
    el("div", { class: `stat ${cls}` },
      el("div", { class: "stat-icon" }, icon(ico, 22)),
      el("div", {}, el("div", { class: "stat-num", text: num }), el("div", { class: "stat-label", text: label }))
    );

  const pct = (n) => (total ? (n / total) * 100 : 0);
  const seg = (n, cls) => el("span", { class: cls, style: `width:${pct(n)}%` });
  const legend = (label, n, color) =>
    el("li", {}, el("span", { class: "dot", style: `background:${color}` }), `${label}: `, el("strong", { text: n }));

  const counts = {};
  state.books.forEach((b) => { const c = b.category || "Uncategorised"; counts[c] = (counts[c] || 0) + 1; });
  const top = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const max = top.length ? top[0][1] : 1;

  const due = [...borrowed].sort((a, b) => (a.dueDate || "").localeCompare(b.dueDate || "")).slice(0, 6);

  return el("div", {},
    el("section", { class: "welcome" },
      el("div", {},
        el("h1", { text: `${greeting()}, Librarian` }),
        el("p", { text: overdue.length ? (overdue.length === 1 ? "1 book is overdue and needs attention." : `${overdue.length} books are overdue and need attention.`) : "Everything is on schedule. There are no overdue books." })
      ),
      el("div", { class: "welcome-actions" },
        el("a", { href: "#borrow", class: "btn btn-light", text: "Borrow a book" }),
        el("a", { href: "#books", class: "btn btn-outline-light", text: "Browse books" })
      )
    ),
    el("div", { class: "stats" },
      stat(total, "Total books", "", "books"),
      stat(state.members.length, "Total members", "is-members", "members"),
      stat(borrowed.length, "Borrowed books", "is-borrowed", "borrow"),
      stat(overdue.length, "Overdue books", "is-overdue", "alert")
    ),
    el("div", { class: "grid-2" },
      el("div", { class: "card" },
        el("h2", { text: "Collection overview" }),
        total
          ? el("div", {},
              el("div", { class: "seg-bar", role: "img", "aria-label": `${available} available, ${onTime} borrowed, ${overdue.length} overdue` },
                seg(available, "seg-available"), seg(onTime, "seg-borrowed"), seg(overdue.length, "seg-overdue")),
              el("ul", { class: "legend" }, legend("Available", available, "#3fae7d"), legend("Borrowed", onTime, "#e0a23a"), legend("Overdue", overdue.length, "#d14343")))
          : el("p", { class: "hint", text: "Add books to see how your collection is being used." })
      ),
      el("div", { class: "card" },
        el("h2", { text: "Books by category" }),
        top.length
          ? el("ul", { class: "bars" }, ...top.map(([name, n]) =>
              el("li", { class: "bar-row" },
                el("span", { class: "bar-label", text: name }),
                el("span", { class: "bar-track" }, el("span", { class: "bar-fill", style: `width:${(n / max) * 100}%` })),
                el("span", { class: "bar-num", text: n }))))
          : el("p", { class: "hint", text: "Categories will appear here once you add books." })
      )
    ),
    el("div", { class: "card" },
      el("h2", { text: "Due soon and overdue" }),
      table(
        [
          { label: "Book", cell: "cell-title", render: (b) => el("div", { class: "person" }, cover(b.title), el("span", { text: b.title })) },
          { label: "Borrowed by", render: (b) => memberName(b.borrowedBy) },
          { label: "Due date", render: dueCell },
          { label: "Status", render: badge },
        ],
        due,
        "No books are currently borrowed."
      )
    )
  );
}

/* ---------- Books ---------- */

function bookForm(book) {
  openForm({
    title: book ? "Edit book" : "Add book",
    fields: [
      { name: "title", label: "Title" },
      { name: "author", label: "Author" },
      { name: "category", label: "Category", list: "categoryList" },
    ],
    values: book || {},
    submitLabel: book ? "Save changes" : "Add book",
    onSubmit: async (data) => {
      if (book) {
        const updated = await api.update("books", book.id, { ...book, ...data });
        state.books = state.books.map((b) => (b.id === book.id ? updated : b));
        showToast("Book updated.");
      } else {
        const created = await api.create("books", { ...data, borrowedBy: "", borrowedAt: "", dueDate: "" });
        state.books.push(created);
        showToast("Book added.");
      }
      render();
    },
  });
}

async function deleteBook(book) {
  if (isBorrowed(book)) return showToast("This book is borrowed. Return it before deleting.", "error");
  if (!confirm(`Delete "${book.title}"?`)) return;
  try {
    await api.remove("books", book.id);
    state.books = state.books.filter((b) => b.id !== book.id);
    showToast("Book deleted.");
    render();
  } catch {
    showToast("Couldn't delete the book.", "error");
  }
}

function booksView() {
  const host = el("div");
  const count = el("p", { class: "result-count" });

  const refresh = () => {
    const q = state.search.trim().toLowerCase();
    const keys = state.searchField === "all" ? ["title", "author", "category"] : [state.searchField];
    const rows = state.books.filter((b) => !q || keys.some((k) => String(b[k] || "").toLowerCase().includes(q)));
    count.textContent = `Showing ${rows.length} of ${state.books.length} books`;
    host.replaceChildren(
      table(
        [
          { label: "Title", cell: "cell-title", render: (b) => el("div", { class: "person" }, cover(b.title), el("span", { text: b.title })) },
          { label: "Author", render: (b) => b.author },
          { label: "Category", render: (b) => (b.category ? el("span", { class: "chip", text: b.category }) : "-") },
          { label: "Status", render: badge },
          {
            label: "Actions",
            render: (b) => el("div", { class: "row-actions" }, makeButton("Edit", "", () => bookForm(b)), makeButton("Delete", "btn-danger", () => deleteBook(b))),
          },
        ],
        rows,
        q ? "No books match your search." : "No books yet. Add your first book."
      )
    );
  };

  const search = el("input", { type: "search", placeholder: "Search books", "aria-label": "Search books", value: state.search });
  search.addEventListener("input", () => { state.search = search.value; refresh(); });

  const field = el("select", { "aria-label": "Search in" },
    el("option", { value: "all", text: "All fields" }),
    el("option", { value: "title", text: "Title" }),
    el("option", { value: "author", text: "Author" }),
    el("option", { value: "category", text: "Category" })
  );
  field.value = state.searchField;
  field.addEventListener("change", () => { state.searchField = field.value; refresh(); });

  refresh();
  return el("div", {},
    pageHead("Books", `${state.books.length} in the collection`, el("button", { class: "btn btn-primary", type: "button", onclick: () => bookForm(), text: "Add book" })),
    el("div", { class: "toolbar" }, search, field),
    count,
    host
  );
}

/* ---------- Members ---------- */

function memberForm(member) {
  openForm({
    title: member ? "Edit member" : "Add member",
    fields: [
      { name: "name", label: "Full name" },
      { name: "email", label: "Email", type: "email" },
      { name: "phone", label: "Phone (optional)", type: "tel", required: false },
    ],
    values: member || {},
    submitLabel: member ? "Save changes" : "Add member",
    onSubmit: async (data) => {
      if (member) {
        const updated = await api.update("members", member.id, { ...member, ...data });
        state.members = state.members.map((m) => (m.id === member.id ? updated : m));
        showToast("Member updated.");
      } else {
        state.members.push(await api.create("members", data));
        showToast("Member added.");
      }
      render();
    },
  });
}

async function deleteMember(member) {
  if (state.books.some((b) => String(b.borrowedBy) === String(member.id))) {
    return showToast("This member still has borrowed books. Return them first.", "error");
  }
  if (!confirm(`Delete ${member.name}?`)) return;
  try {
    await api.remove("members", member.id);
    state.members = state.members.filter((m) => m.id !== member.id);
    showToast("Member deleted.");
    render();
  } catch {
    showToast("Couldn't delete the member.", "error");
  }
}

function membersView() {
  const countFor = (m) => state.books.filter((b) => String(b.borrowedBy) === String(m.id)).length;
  return el("div", {},
    pageHead("Members", `${state.members.length} registered`, el("button", { class: "btn btn-primary", type: "button", onclick: () => memberForm(), text: "Add member" })),
    table(
      [
        { label: "Name", cell: "cell-title", render: (m) => el("div", { class: "person" }, avatar(m.name), el("span", { text: m.name })) },
        { label: "Email", render: (m) => m.email },
        { label: "Phone", render: (m) => m.phone || "-" },
        { label: "Books out", render: countFor },
        {
          label: "Actions",
          render: (m) => el("div", { class: "row-actions" }, makeButton("Edit", "", () => memberForm(m)), makeButton("Delete", "btn-danger", () => deleteMember(m))),
        },
      ],
      state.members,
      "No members yet. Add your first member."
    )
  );
}

/* ---------- Borrow & Return ---------- */

async function saveBook(book, changes, message) {
  try {
    const updated = await api.update("books", book.id, { ...book, ...changes });
    state.books = state.books.map((b) => (b.id === book.id ? updated : b));
    showToast(message);
  } catch {
    showToast("Couldn't save. Please try again.", "error");
  }
  render();
}

function borrowView() {
  const available = state.books.filter((b) => !isBorrowed(b));
  const memberSel = el("select", { id: "bMember", required: true }, el("option", { value: "", text: "Select member" }), ...state.members.map((m) => el("option", { value: m.id, text: m.name })));
  const bookSel = el("select", { id: "bBook", required: true }, el("option", { value: "", text: "Select book" }), ...available.map((b) => el("option", { value: b.id, text: `${b.title} (${b.author})` })));
  const due = el("input", { id: "bDue", type: "date", required: true, min: todayISO(), value: addDays(14) });
  const borrowBtn = el("button", { class: "btn btn-primary", type: "submit", text: "Borrow book" });

  const form = el("form", { class: "borrow-form", novalidate: true },
    el("div", { class: "field" }, el("label", { for: "bMember", text: "Member" }), memberSel),
    el("div", { class: "field" }, el("label", { for: "bBook", text: "Book" }), bookSel),
    el("div", { class: "field" }, el("label", { for: "bDue", text: "Due date" }), due),
    borrowBtn
  );

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!memberSel.value || !bookSel.value || !due.value) return showToast("Choose a member, a book and a due date.", "error");
    if (due.value < todayISO()) return showToast("The due date can't be in the past.", "error");
    const book = state.books.find((b) => String(b.id) === bookSel.value);
    borrowBtn.disabled = true;
    await saveBook(book, { borrowedBy: memberSel.value, borrowedAt: todayISO(), dueDate: due.value }, "Book borrowed.");
  });

  const hint = !state.members.length ? "Add a member first." : !available.length ? "All books are currently borrowed, or no books have been added yet." : "";

  const borrowed = state.books.filter(isBorrowed);
  const rows = (state.borrowFilter === "overdue" ? borrowed.filter(isOverdue) : borrowed).sort((a, b) => (a.dueDate || "").localeCompare(b.dueDate || ""));

  const tab = (value, label) =>
    el("button", { type: "button", class: "tab", "aria-pressed": String(state.borrowFilter === value), onclick: () => { state.borrowFilter = value; render(); }, text: label });

  return el("div", {},
    pageHead("Borrow & Return", "Lend books to members and check them back in."),
    el("div", { class: "card" }, el("h2", { text: "Borrow a book" }), form, hint ? el("p", { class: "hint", text: hint }) : null),
    el("div", { class: "tabs" }, tab("all", `Borrowed (${borrowed.length})`), tab("overdue", `Overdue (${borrowed.filter(isOverdue).length})`)),
    table(
      [
        { label: "Book", cell: "cell-title", render: (b) => el("div", { class: "person" }, cover(b.title), el("span", { text: b.title })) },
        { label: "Member", render: (b) => memberName(b.borrowedBy) },
        { label: "Borrowed on", render: (b) => fmtDate(b.borrowedAt) },
        { label: "Due date", render: dueCell },
        { label: "Status", render: badge },
        { label: "Action", render: (b) => makeButton("Return", "", () => saveBook(b, { borrowedBy: "", borrowedAt: "", dueDate: "" }, "Book returned.")) },
      ],
      rows,
      state.borrowFilter === "overdue" ? "No overdue books. Nice work." : "No books are currently borrowed."
    )
  );
}

/* ---------- Routing and start-up ---------- */

const views = { dashboard: dashboardView, books: booksView, members: membersView, borrow: borrowView };
const titles = { dashboard: "Dashboard", books: "Books", members: "Members", borrow: "Borrow & Return" };

function render() {
  const route = location.hash.slice(1);
  const name = views[route] ? route : "dashboard";
  document.querySelectorAll("#nav a").forEach((a) => {
    const on = a.dataset.view === name;
    a.classList.toggle("active", on);
    if (on) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  });
  $("#topTitle").textContent = titles[name];
  document.title = `${titles[name]} | LibraryHub`;

  if (!state.loaded) {
    if (state.error) {
      const failed = state.error.startsWith("Couldn");
      viewEl.replaceChildren(el("div", { class: `notice ${failed ? "error" : ""}` },
        el("p", { text: state.error }),
        failed ? el("button", { type: "button", class: "btn btn-ghost retry", text: "Try again", onclick: () => { state.error = ""; render(); init(); } }) : null
      ));
    } else {
      viewEl.replaceChildren(el("div", { class: "stats", "aria-busy": "true" }, ...[1, 2, 3, 4].map(() => el("div", { class: "stat skeleton" }))));
    }
    return;
  }
  viewEl.replaceChildren(views[name]());
}

async function init() {
  if (API_BASE.includes("YOUR_PROJECT_ID")) {
    state.error = "Setup needed: add your MockAPI base URL to API_BASE at the top of script.js.";
    return render();
  }
  try {
    const [books, members] = await Promise.all([api.list("books"), api.list("members")]);
    state.books = books.sort(byId);
    state.members = members.sort(byId);
    state.loaded = true;
  } catch (err) {
    state.error = `Couldn't load data. ${err.message}. Check your API_BASE URL and that the books and members resources exist.`;
  }
  render();
}

/* Mobile menu */
const sidebar = $("#sidebar");
const backdrop = $("#backdrop");
const menuBtn = $("#menuBtn");
function setMenu(open) {
  sidebar.classList.toggle("open", open);
  backdrop.classList.toggle("show", open);
  menuBtn.setAttribute("aria-expanded", String(open));
}
menuBtn.addEventListener("click", () => setMenu(!sidebar.classList.contains("open")));
backdrop.addEventListener("click", () => setMenu(false));
document.addEventListener("keydown", (e) => { if (e.key === "Escape") setMenu(false); });
window.addEventListener("hashchange", () => { setMenu(false); render(); window.scrollTo(0, 0); });

$("#today").textContent = new Date().toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
$("#year").textContent = new Date().getFullYear();

init();