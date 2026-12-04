export function filterMessages(messages, query = "", view = "inbox") {
  const q = query.trim().toLowerCase();
  return messages.filter(m => (view === "trash" ? m.trashed : !m.trashed && (view !== "unread" || m.unread)) &&
    [m.sender, m.subject, m.category].some(value => value.toLowerCase().includes(q)));
}
export function moveMessages(messages, ids, trashed) {
  const selected = new Set(ids);
  return messages.map(m => selected.has(m.id) ? {...m, trashed} : m);
}
export function toggleSelection(ids, id) {
  const selected = new Set(ids);
  if (selected.has(id)) selected.delete(id); else selected.add(id);
  return [...selected];
}
