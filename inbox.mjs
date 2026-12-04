export function filterMessages(messages, query = "", view = "inbox", category = "") {
  const search = query.trim().toLowerCase();
  return messages.filter(message => {
    const inMailbox = view === "trash"
      ? message.trashed
      : !message.trashed && (view !== "unread" || message.unread);
    return inMailbox && (!category || message.category === category) &&
      [message.sender, message.subject, message.category]
        .some(value => value.toLowerCase().includes(search));
  });
}

export function mailboxCounts(messages) {
  const counts = { inbox: 0, unread: 0, trash: 0 };
  for (const message of messages) {
    if (message.trashed) {
      counts.trash += 1;
    } else {
      counts.inbox += 1;
      counts.unread += Number(message.unread);
    }
  }
  return counts;
}

function updateMessages(messages, ids, fields) {
  const selected = new Set(ids);
  return messages.map(message => selected.has(message.id) ? { ...message, ...fields } : message);
}

export function moveMessages(messages, ids, trashed) {
  return updateMessages(messages, ids, { trashed });
}

export function markMessages(messages, ids, unread) {
  return updateMessages(messages, ids, { unread });
}

export function toggleSelection(ids, id) {
  const selected = new Set(ids);
  if (selected.has(id)) selected.delete(id);
  else selected.add(id);
  return [...selected];
}

export function restoreSampleState(seed, stored) {
  if (!Array.isArray(stored)) throw new TypeError("Invalid sample inbox");
  const updates = new Map(stored.map(message => {
    if (!Number.isInteger(message?.id) ||
        typeof message.unread !== "boolean" || typeof message.trashed !== "boolean") {
      throw new TypeError("Invalid sample message");
    }
    return [message.id, { unread: message.unread, trashed: message.trashed }];
  }));
  return seed.map(message => ({ ...message, ...updates.get(message.id) }));
}
