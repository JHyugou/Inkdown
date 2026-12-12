// Small, local-only playground. Uses the same schema fixes as the desktop editor.
import {Editor} from '@tiptap/core';
import {EditorState} from '@tiptap/pm/state';
import StarterKit from '@tiptap/starter-kit';
import TaskItem from '@tiptap/extension-task-item';
import {Markdown} from 'tiptap-markdown';
import {TaskListMd,BoldMd,ItalicMd,StrikeMd,HardBreakMd} from '../../src/editor/markdown-fixes.ts';

const el=id=>document.getElementById(id);
const source=el('source'), rich=el('rich'), pad=document.querySelector('.pad');
const sample=source.value;
const modeButtons=[...document.querySelectorAll('[data-mode]')];
const tools=[...document.querySelectorAll('[data-tool]')];
let mode='split', parsed=sample, timer;
const editor=new Editor({
  element:rich,
  content:sample,editable:false,injectCSS:false,
  extensions:[
    StarterKit.configure({link:false,underline:false,bold:false,italic:false,strike:false,hardBreak:false}),
    TaskListMd, TaskItem.configure({nested:true}), BoldMd, ItalicMd, StrikeMd, HardBreakMd,
    Markdown.configure({html:false, tightLists:true, bulletListMarker:'-',breaks:true,transformPastedText:true})
  ],
  editorProps:{
    attributes:{'aria-label':'试写排版区',spellcheck:'false'},
    // Keep remote media out of the playground, including when pasting rich text.
    handlePaste(view,event){
      if(!event.clipboardData?.types.includes('text/html'))return false;
      event.preventDefault();
      view.dispatch(view.state.tr.insertText(event.clipboardData.getData('text/plain')));
      return true;
    }
  },
  onUpdate({editor}){
    if(mode!=='rich')return;
    source.value=parsed=editor.storage.markdown.getMarkdown();
    refresh();
  },
  onSelectionUpdate:refresh
});
editor.storage.markdown.parser.md.disable('image');

function refresh(){
  el('count').textContent=Array.from(source.value.replace(/\s/g,'')).length+' 字符';
  const active={task:'taskList',quote:'blockquote',list:'bulletList'};
  for(const button of tools) {
    const id=button.dataset.tool;
    button.setAttribute('aria-pressed',mode==='rich' && editor.isActive(active[id]||id));
  }
}
function preview(){
  clearTimeout(timer);
  if(parsed===source.value)return;
  editor.commands.setContent(source.value,{emitUpdate:false});
  // Edits to raw text begin a new visual history, not one undo step per keystroke.
  const {doc,plugins}=editor.state;
  editor.view.updateState(EditorState.create({doc,plugins}));
  parsed=source.value;
}
source.addEventListener('input',()=>{
  clearTimeout(timer);
  if(mode==='split')timer=setTimeout(preview,75);
  refresh();
});
source.addEventListener('scroll',()=>{
  if(mode==='split'){
    const available=source.scrollHeight-source.clientHeight;
    if(available>0) rich.scrollTop=(rich.scrollHeight-rich.clientHeight)*source.scrollTop/available;
  }
});
function setMode(next){
  preview();
  mode=next;
  pad.dataset.view=mode;
  source.inert=mode==='rich';
  rich.inert=mode==='source';
  for(const b of modeButtons)b.setAttribute('aria-pressed',mode===b.dataset.mode);
  editor.setEditable(mode==='rich',false);
  refresh();
}
for(const b of modeButtons)b.onclick=()=>setMode(b.dataset.mode);
function applySource(id) {
  const text=source.value;
  let a=source.selectionStart,b=source.selectionEnd;
  const mark={bold:'**',italic:'*',code:'\x60'}[id];
  let insert, caret, length;
  if(mark){
    const word=text.slice(a,b)||'文字';
    const remove=a>=mark.length && text.slice(a-mark.length,a)===mark && text.slice(b,b+mark.length)===mark;
    if(remove){a-=mark.length;b+=mark.length}
    insert=remove?word:mark+word+mark;
    caret=remove?a:a+mark.length;
    length=word.length;
  }else{
    a=text.lastIndexOf('\n',a-1)+1;
    const end=text.indexOf('\n',b);
    b=end===-1?text.length:end;
    const prefix={heading:'## ',quote:'> ',task:'- [ ] ',list:'- '}[id];
    const lines=text.slice(a,b).split('\n');
    const remove=lines.every(line=>line.startsWith(prefix));
    insert=lines.map(line=>remove?line.slice(prefix.length):prefix+line.replace(/^(#{1,6} |>|- \[[xX ]\] |- )\s*/,'')).join('\n');
    caret=a+insert.length;length=0;
  }
  source.focus({preventScroll:true});
  source.setSelectionRange(a,b);
  if(!document.execCommand('insertText',false,insert))source.setRangeText(insert,a,b);
  source.setSelectionRange(caret,caret+length);
  preview();refresh();
}
const command={
  heading:c=>c.toggleHeading({level:2}),bold:c=>c.toggleBold(),italic:c=>c.toggleItalic(),
  code:c=>c.toggleCode(),quote:c=>c.toggleBlockquote(),list:c=>c.toggleBulletList(),task:c=>c.toggleTaskList()
};
for(const b of tools) {
  b.onmousedown=e=>e.preventDefault();
  b.onclick=()=>{
    const id=b.dataset.tool;
    if(mode==='rich'){command[id](editor.chain().focus()).run();refresh()}
    else applySource(id);
  };
}
source.addEventListener('keydown',e=>{
  if(!e.ctrlKey&&!e.metaKey)return;
  const k=e.key.toLowerCase();
  if(k==='b'||k==='i'){e.preventDefault();applySource(k==='b'?'bold':'italic')}
});
function reset(){
  source.value=sample;
  setMode('split');
  source.scrollTop=rich.scrollTop=0;
  source.setSelectionRange(0,0);
}
el('reset').onclick=()=>source.value===sample?reset():el('confirm').showModal();
el('reset-ok').onclick=()=>{reset();el('confirm').close()};
el('save').onclick=()=>{
  const href=URL.createObjectURL(new Blob([source.value],{type:'text/markdown;charset=utf-8'}));
  const link=document.createElement('a');
  link.href=href; link.download='海风手记.md';
  link.click();
  setTimeout(()=>URL.revokeObjectURL(href),15000);
};
setMode('split');
