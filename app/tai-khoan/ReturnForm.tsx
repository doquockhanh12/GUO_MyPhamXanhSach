"use client";
import {useState,type FormEvent} from 'react';
import type {ReturnItem} from '@/lib/customer';
import {customerRequest} from '@/components/Customer';
import s from './account.module.css';

async function photo(file:File) {
  if(file.size>8*1024*1024||!['image/jpeg','image/webp','image/png'].includes(file.type))throw Error();
  const bitmap=await createImageBitmap(file);
  try{
    const scale=Math.min(1,1024/Math.max(bitmap.width,bitmap.height));
    const canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(scale*bitmap.width));
    canvas.height=Math.max(1,Math.round(scale*bitmap.height));
    const ctx=canvas.getContext('2d');
    if(!ctx)throw Error();
    ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
    for(const quality of [.78,.62,.46]){
      const value=canvas.toDataURL('image/jpeg',quality).split(',')[1];
      if(value?.length&&value.length<=450000)return value;
    }
    throw Error();
  }finally{bitmap.close();}
}

export default function ReturnForm({number,items,cancel,done}:{number:string;items:ReturnItem[];cancel:()=>void;done:()=>void}){
  const [qty,choose]=useState<Record<string,number>>(items.length===1?{[items[0].sku]:1}:{});
  const [busy,setBusy]=useState(false),[error,fail]=useState('');
  const selected=items.filter(i=>qty[i.sku]>0);
  async function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault();
    if(busy||!selected.length)return;
    const form=new FormData(e.currentTarget),files=form.getAll('images').filter((v):v is File=>v instanceof File&&v.size>0);
    const reason=String(form.get('reason')||'').trim();
    if(!reason)return fail('Hãy nhập lý do trả hàng.');
    if(files.length>2)return fail('Chọn tối đa 2 ảnh.');
    setBusy(true);fail('');
    try{
      const photos=await Promise.all(files.map(photo));
      const result=await customerRequest({action:'return',ref:number,reason,photos,items:selected.map(i=>({sku:i.sku,qty:qty[i.sku]}))});
      if(!result.error)done();else fail(result.error);
    }catch{fail('Chọn ảnh JPG, PNG hoặc WebP tối đa 8 MB mỗi ảnh.');}
    finally{setBusy(false);}
  }
  return <form className={s.returnBox} onSubmit={submit}>
    <h3>Yêu cầu trả hàng · {number}</h3>
    {items.map(i=><div className={s.returnLine} key={i.sku}>
      <label><input type="checkbox" disabled={busy} checked={!!qty[i.sku]} onChange={e=>choose({...qty,[i.sku]:e.target.checked?1:0})}/>{i.title}</label>
      <select disabled={busy||!qty[i.sku]} aria-label={"Số lượng trả "+i.title} value={qty[i.sku]||1} onChange={e=>choose({...qty,[i.sku]:Number(e.target.value)})}>
        {Array.from({length:i.qty},(_,j)=><option value={j+1} key={j}>{j+1} / {i.qty}</option>)}
      </select>
    </div>)}
    <label>Lý do trả hàng<textarea name="reason" required maxLength={400} rows={2} disabled={busy} placeholder="Mô tả vấn đề của sản phẩm"/></label>
    <label>Ảnh minh chứng (tùy chọn, tối đa 2 ảnh)<input name="images" type="file" accept="image/jpeg,image/png,image/webp" multiple disabled={busy}/></label>
    <small>Vui lòng chờ GUO duyệt trước khi gửi hàng về. Đơn trả hàng không tích Lá.</small>
    {error&&<p role="alert">{error}</p>}
    <div className={s.orderButtons}><button type="submit" className="guo-primary" disabled={busy||!selected.length}>{busy?'Đang gửi…':'Gửi yêu cầu'}</button>
      <button type="button" className={s.text} disabled={busy} onClick={cancel}>Hủy</button></div>
  </form>;
}
