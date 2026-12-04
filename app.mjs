import {
  filterMessages, mailboxCounts, markMessages, moveMessages, restoreSampleState, toggleSelection,
} from "./inbox.mjs";

const seed = [
  ["Northstar Studio", "Design review notes", "Work", true],
  ["Atlas Billing", "November invoice", "Finance", false],
  ["Engineering Weekly", "Backend patterns digest", "Updates", true],
  ["Campus Careers", "Interview preparation resources", "Career", true],
  ["Project Team", "Sprint planning agenda", "Work", false],
  ["Bookshop", "Your order confirmation", "Shopping", false],
  ["Dev Journal", "Testing asynchronous workflows", "Updates", true],
  ["Bank Statements", "Monthly account summary", "Finance", false],
  ["Community Events", "December meetup invitation", "Updates", true],
  ["Recruiting Desk", "Application received", "Career", false],
  ["Cloud Workspace", "Service maintenance window", "Work", false],
  ["Courier Desk", "Delivery scheduled for Friday", "Shopping", true],
].map(([sender, subject, category, unread], index) => ({
  id: index + 1, sender, subject, category, unread, trashed: false,
}));

const storageKey = "inbox-cleaner.sample.v1";
const $ = id => document.getElementById(id);
const list = $("messages");
const dialog = $("confirm");
const mailboxButtons = document.querySelectorAll("[data-view]");
const viewDescriptions = {
  inbox: "Search, filter, and organize sample messages.",
  unread: "Review sample messages marked unread.",
  trash: "Restore messages to the inbox at any time.",
};
let messages = restoreSampleState(seed, []);
let selected = [];
let view = "inbox";
let pendingAction;

function storageNotice(text) {
  $("storage-error").textContent = text;
  $("storage-error").hidden = false;
}

try {
  messages = restoreSampleState(seed, JSON.parse(localStorage.getItem(storageKey) ?? "[]"));
} catch {
  storageNotice("Saved changes could not be loaded. The sample inbox has been restored.");
}

function persist() {
  try {
    const state = messages.map(({ id, unread, trashed }) => ({ id, unread, trashed }));
    localStorage.setItem(storageKey, JSON.stringify(state));
    $("storage-error").hidden = true;
  } catch {
    storageNotice("This browser could not save changes. They are available until you reload.");
  }
}

function currentMessages() {
  return filterMessages(messages, $("search").value, view, $("category").value);
}

function messageRow(message) {
  const row = document.createElement("li");
  row.className = "message";
  row.classList.toggle("unread", message.unread);
  const check = document.createElement("input");
  check.type = "checkbox";
  check.checked = selected.includes(message.id);
  check.setAttribute("aria-label", `Select ${message.subject}`);
  check.addEventListener("change", () => {
    selected = toggleSelection(selected, message.id);
    renderActions(currentMessages());
  });
  row.append(check);

  const sender = document.createElement("span");
  sender.className = "sender";
  sender.textContent = message.sender;
  row.append(sender);

  const subject = document.createElement("span");
  subject.className = "subject";
  if (message.unread) {
    const unread = document.createElement("span");
    unread.className = "unread-indicator";
    unread.textContent = "Unread";
    subject.append(unread);
  }
  subject.append(message.subject);
  row.append(subject);

  const category = document.createElement("span");
  category.className = "category";
  category.textContent = message.category;
  row.append(category);
  return row;
}

function renderActions(visible) {
  const selectedMessages = visible.filter(message => selected.includes(message.id));
  $("selection").textContent = `${selected.length} selected`;
  $("select-all").checked = visible.length > 0 && selected.length === visible.length;
  $("select-all").indeterminate = selected.length > 0 && selected.length < visible.length;
  $("select-all").disabled = visible.length === 0;
  $("mark-read").hidden = view === "trash";
  $("mark-unread").hidden = view === "trash";
  $("mark-read").disabled = !selectedMessages.some(message => message.unread);
  $("mark-unread").disabled = !selectedMessages.some(message => !message.unread);
  $("move").disabled = selected.length === 0;
  $("move").textContent = view === "trash" ? "Restore selected" : "Move to trash";
}

function render() {
  const visible = currentMessages();
  const ids = new Set(visible.map(message => message.id));
  selected = selected.filter(id => ids.has(id));
  $("heading").textContent = view[0].toUpperCase() + view.slice(1);
  $("view-description").textContent = viewDescriptions[view];
  $("results").textContent = `${visible.length} ${visible.length === 1 ? "message" : "messages"} shown`;
  for (const [mailbox, count] of Object.entries(mailboxCounts(messages))) {
    $(`${mailbox}-count`).textContent = count;
  }
  for (const button of mailboxButtons) {
    button.setAttribute("aria-pressed", String(button.dataset.view === view));
  }
  renderActions(visible);
  const rows = visible.map(messageRow);
  if (!rows.length) {
    const empty = document.createElement("li");
    empty.className = "empty";
    empty.textContent = $("search").value.trim() || $("category").value
      ? "No messages match these filters. Try a different search or category."
      : `Your ${view === "unread" ? "unread list" : view} is empty.`;
    rows.push(empty);
  }
  list.replaceChildren(...rows);
}

function finishAction(next, status) {
  messages = next;
  selected = [];
  persist();
  render();
  $("status").textContent = status;
  const focusTarget = $("select-all").disabled ? $("heading") : $("select-all");
  focusTarget.focus();
}

function confirmAction(title, description, label, action) {
  $("confirm-title").textContent = title;
  $("confirm-copy").textContent = description;
  $("confirm-action").textContent = label;
  pendingAction = action;
  dialog.returnValue = "cancel";
  dialog.showModal();
}

dialog.addEventListener("close", () => {
  const action = pendingAction;
  pendingAction = undefined;
  if (dialog.returnValue === "confirm") action?.();
});

function clearSelection() {
  selected = [];
  $("status").textContent = "";
  render();
}

for (const button of mailboxButtons) {
  button.addEventListener("click", () => {
    view = button.dataset.view;
    clearSelection();
  });
}

$("search").addEventListener("input", clearSelection);
$("category").addEventListener("change", clearSelection);
$("select-all").addEventListener("change", event => {
  const visible = currentMessages();
  selected = event.target.checked ? visible.map(message => message.id) : [];
  list.querySelectorAll("input").forEach(check => { check.checked = event.target.checked; });
  renderActions(visible);
});

function markSelected(unread) {
  const ids = currentMessages()
    .filter(message => selected.includes(message.id) && message.unread !== unread)
    .map(message => message.id);
  const label = ids.length === 1 ? "message" : "messages";
  finishAction(markMessages(messages, ids, unread), `${ids.length} ${label} marked ${unread ? "unread" : "read"}.`);
}

$("mark-read").addEventListener("click", () => markSelected(false));
$("mark-unread").addEventListener("click", () => markSelected(true));
$("move").addEventListener("click", () => {
  const ids = [...selected];
  const label = `${ids.length} ${ids.length === 1 ? "message" : "messages"}`;
  if (view === "trash") {
    finishAction(moveMessages(messages, ids, false), `${label} restored to Inbox.`);
    return;
  }
  confirmAction(
    `Move ${label} to Trash?`,
    "You can restore these sample messages from Trash.",
    "Move to trash",
    () => finishAction(moveMessages(messages, ids, true), `${label} moved to Trash.`),
  );
});

$("reset").addEventListener("click", () => {
  confirmAction(
    "Reset the sample inbox?",
    "This clears your saved changes and restores the original sample messages.",
    "Reset sample inbox",
    () => {
      view = "inbox";
      $("search").value = "";
      $("category").value = "";
      finishAction(restoreSampleState(seed, []), "Sample inbox reset.");
    },
  );
});

for (const category of [...new Set(seed.map(message => message.category))].sort()) {
  $("category").add(new Option(category, category));
}
for (const id of ["search", "category", "reset"]) $(id).disabled = false;
render();
$("loading").hidden = true;
