import assert from "node:assert/strict";
import { test } from "node:test";
import { filterMessages, mailboxCounts, markMessages, moveMessages, restoreSampleState, toggleSelection } from "./inbox.mjs";
const messages = [
  {id:1,sender:"Atlas",subject:"Invoice",category:"Finance",unread:true,trashed:false},
  {id:2,sender:"Studio",subject:"Newsletter",category:"Updates",unread:false,trashed:false},
  {id:3,sender:"Team",subject:"Meeting",category:"Work",unread:true,trashed:true}
];
test("search is case insensitive and trimmed",()=>assert.deepEqual(filterMessages(messages," INVOICE ").map(m=>m.id),[1]));
test("unread excludes trash",()=>assert.deepEqual(filterMessages(messages,"","unread").map(m=>m.id),[1]));
test("trash view",()=>assert.deepEqual(filterMessages(messages,"","trash").map(m=>m.id),[3]));
test("move and restore without mutating source",()=>{const moved=moveMessages(messages,[1],true);assert.equal(moved[0].trashed,true);assert.equal(messages[0].trashed,false);assert.deepEqual(moveMessages(moved,[1],false),messages)});
test("selection toggles without duplicates",()=>{assert.deepEqual(toggleSelection([1],1),[]);assert.deepEqual(toggleSelection([1],2),[1,2])});
test("unknown ids do not affect messages",()=>assert.deepEqual(moveMessages(messages,[99],true),messages));

test("category combines with search and mailbox", () => {
  assert.deepEqual(filterMessages(messages, "atlas", "unread", "Finance"), [messages[0]]);
  assert.deepEqual(filterMessages(messages, "atlas", "unread", "Updates"), []);
  assert.deepEqual(filterMessages(messages, "", "inbox", "Work"), []);
  assert.deepEqual(filterMessages(messages, "", "trash", "Work"), [messages[2]]);
});

test("counts exclude trash from inbox and unread totals", () => {
  assert.deepEqual(mailboxCounts(messages), { inbox: 2, unread: 1, trash: 1 });
  assert.deepEqual(mailboxCounts(moveMessages(messages, [1, 2], true)), { inbox: 0, unread: 0, trash: 3 });
});

test("read changes retain mailbox and original message data", () => {
  const updated = markMessages(messages, [1, 99], false);
  assert.deepEqual(filterMessages(updated, "", "unread"), []);
  assert.equal(updated[0].subject, "Invoice");
  assert.equal(messages[0].unread, true);
  assert.equal(updated[2], messages[2]);
});

test("saved state only applies mailbox flags to known sample messages", () => {
  const saved = [{ id: 1, unread: false, trashed: true, subject: "Injected" }, { id: 91, unread: false, trashed: true }];
  assert.deepEqual(restoreSampleState(messages, saved), [
    { ...messages[0], unread: false, trashed: true },
    messages[1],
    messages[2],
  ]);
  assert.throws(() => restoreSampleState(messages, { id: 1 }), TypeError);
  assert.throws(() => restoreSampleState(messages, [null]), TypeError);
  assert.throws(() => restoreSampleState(messages, [{ id: 1, unread: "false", trashed: false }]), TypeError);
});
