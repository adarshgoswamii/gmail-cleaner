import {filterMessages,moveMessages,toggleSelection} from "./inbox.mjs";
const seed=[
["Northstar Studio","Design review notes","Work",true],
["Atlas Billing","November invoice","Finance",false],
["Engineering Weekly","Backend patterns digest","Updates",true],
["Campus Careers","Interview preparation resources","Career",true],
["Project Team","Sprint planning agenda","Work",false],
["Bookshop","Your order confirmation","Shopping",false],
["Dev Journal","Testing asynchronous workflows","Updates",true],
["Cloud Workspace","Usage summary","Finance",false],
["Community Events","December meetup invitation","Updates",true],
["Recruiting Desk","Application received","Career",false]
].map(([sender,subject,category,unread],i)=>({id:i+1,sender,subject,category,unread,trashed:false}));
const $=id=>document.getElementById(id);
let messages=seed.map(m=>({...m})),selected=[],view="inbox";
function render(){
 const visible=filterMessages(messages,$("search").value,view);
 const valid=new Set(visible.map(m=>m.id));selected=selected.filter(id=>valid.has(id));
 $("heading").textContent=view[0].toUpperCase()+view.slice(1);
 for(const key of ["inbox","unread","trash"])$(key+"-count").textContent=filterMessages(messages,"",key).length;
 document.querySelectorAll("[data-view]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.view===view)));
 $("selection").textContent=selected.length+" selected";
 $("move").disabled=!selected.length;$("move").textContent=view==="trash"?"Restore selected":"Move to trash";
 $("select-all").checked=visible.length>0&&selected.length===visible.length;$("select-all").indeterminate=selected.length>0&&selected.length<visible.length;$("select-all").disabled=!visible.length;
 const list=$("messages");list.replaceChildren();
 if(!visible.length){const p=document.createElement("p");p.className="empty";p.textContent="No messages match this view.";list.append(p);}
 for(const m of visible){
  const row=document.createElement("div");row.className="message"+(m.unread?" unread":"");
  const check=document.createElement("input");check.type="checkbox";check.checked=selected.includes(m.id);check.setAttribute("aria-label","Select "+m.subject);
  check.addEventListener("change",()=>{selected=toggleSelection(selected,m.id);render();list.querySelector('[data-id="'+m.id+'"]')?.focus()});check.dataset.id=m.id;row.append(check);
  for(const [key,cls] of [["sender","sender"],["subject","subject"],["category","category"]]){const span=document.createElement("span");span.className=cls;span.textContent=m[key];row.append(span)}
  list.append(row);
 }
}
document.querySelectorAll("[data-view]").forEach(b=>b.addEventListener("click",()=>{view=b.dataset.view;selected=[];$("status").textContent="";render()}));
$("search").addEventListener("input",()=>{selected=[];render()});
$("select-all").addEventListener("change",e=>{selected=e.target.checked?filterMessages(messages,$("search").value,view).map(m=>m.id):[];render()});
$("move").addEventListener("click",()=>{const n=selected.length;messages=moveMessages(messages,selected,view!=="trash");selected=[];render();$("status").textContent=n+(n===1?" message ":" messages ")+(view==="trash"?"restored.":"moved to trash. You can restore them from Trash.")});
$("reset").addEventListener("click",()=>{messages=seed.map(m=>({...m}));selected=[];view="inbox";$("search").value="";render();$("status").textContent="Sample inbox reset."});
render();
