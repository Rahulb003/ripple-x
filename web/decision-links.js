import {esc} from './ui.js'

export function decisionLink(environment,page,fields){
 const url=new URL(location.pathname,location.origin)
 url.search=new URLSearchParams({env:environment,...fields})
 url.hash=page
 return url.href
}
export async function copyText(text,label,{toast,openModal}){
 try{
  await navigator.clipboard.writeText(text)
  toast(label+' copied')
 }catch{
  openModal(label,'<label class="field">Select and copy<textarea id="manual-copy" readonly>'+esc(text)+'</textarea></label>')
  document.querySelector('#manual-copy').select()
 }
}
