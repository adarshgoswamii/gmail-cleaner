import assert from "node:assert/strict";
import { test } from "node:test";
import { filterMessages, moveMessages, toggleSelection } from "./inbox.mjs";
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
